
import type {
  LiveMatch,
  MatchSource,
} from "../src/modules/football/domain/entities/LiveMatch";

import type {
  MatchStatistics,
} from "../src/modules/football/domain/entities/MatchStatistics";

import {
  ObserveLiveMatchPressure,
} from "../src/modules/alert-rules/application/services/ObserveLiveMatchPressure";

import type {
  SupportedSide,
} from "../src/modules/alert-rules/application/services/DetectLeadUnderPressure";

const BASE =
  (
    process.env.FR_API_BASE_URL ??
    "http://127.0.0.1:8000/api/v1"
  ).replace(/\/+$/, "");

const POLL_MS = 90_000;

type Provider = "flashscore" | "sofascore";

const LIVE_STATUSES = new Set([
  "LIVE", "1H", "2H", "ET", "ET1", "ET2",
]);

async function request<T>(
  path: string
): Promise<T> {
  const response = await fetch(
    `${BASE}${path}`,
    {
      signal: AbortSignal.timeout(20_000),
    }
  );

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} en ${path}`
    );
  }

  return await response.json() as T;
}

/*
 * La ruta Live puede devolver
 * los partidos dentro de un objeto.
 *
 * Localizamos los objetos que
 * contienen sources, home,
 * away y status.
 */
function extractMatches(
  payload: unknown
): LiveMatch[] {
  const result: LiveMatch[] = [];
  const seen = new Set<string>();

  function walk(value: unknown): void {
    if (!value || typeof value !== "object") {
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item);
      }
      return;
    }

    const obj = value as Record<string, unknown>;

    if (
      Array.isArray(obj.sources) &&
      obj.home &&
      obj.away &&
      obj.status
    ) {
      const match = value as LiveMatch;

      const key = match.sources
        .filter(
          source =>
            source &&
            typeof source.externalId === "string"
        )
        .map(
          source =>
            `${source.provider}:${source.externalId}`
        )
        .sort()
        .join("|");

      if (key && !seen.has(key)) {
        seen.add(key);
        result.push(match);
      }

      return;
    }

    for (const child of Object.values(obj)) {
      walk(child);
    }
  }

  walk(payload);
  return result;
}

async function getLiveMatches(): Promise<LiveMatch[]> {
  const payload = await request<unknown>(
    "/football/live"
  );

  return extractMatches(payload);
}

const statisticsReader = {
  async execute(
    source: MatchSource
  ): Promise<MatchStatistics[]> {
    const id = encodeURIComponent(
      source.externalId
    );

    const provider = encodeURIComponent(
      source.provider
    );

    const response = await request<{
      statistics?: MatchStatistics[];
    }>(
      `/football/matches/${id}/statistics` +
      `?provider=${provider}`
    );

    if (!Array.isArray(response.statistics)) {
      throw new Error(
        "Invalid statistics response"
      );
    }

    return response.statistics;
  },
};

/*
 * Una sola instancia:
 * el historial debe permanecer
 * entre las consultas.
 */
const observer =
  new ObserveLiveMatchPressure(
    statisticsReader
  );

function sourcesFor(
  match: LiveMatch
): string {
  return match.sources
    .filter(source =>
      source.provider === "flashscore" ||
      source.provider === "sofascore"
    )
    .map(
      source =>
        `${source.provider}:${source.externalId}`
    )
    .join(", ");
}

function isLive(match: LiveMatch): boolean {
  return LIVE_STATUSES.has(
    match.status.short.toUpperCase()
  );
}

async function listMatches(): Promise<void> {
  const matches =
    (await getLiveMatches())
      .filter(isLive)
      .filter(match =>
        match.sources.some(source =>
          source.provider === "flashscore" ||
          source.provider === "sofascore"
        )
      );

  console.log(
    `\nPartidos Live disponibles: ${matches.length}\n`
  );

  for (const match of matches.slice(0, 30)) {
    console.log(
      `${match.home.name} vs ${match.away.name}`
    );

    console.log(
      `  Minuto: ${match.status.minute ?? "?"}`
    );

    console.log(
      `  Fuentes: ${sourcesFor(match)}\n`
    );
  }
}

async function monitor(
  provider: Provider,
  externalId: string,
  supportedSide: SupportedSide
): Promise<void> {
  console.log("\nMONITOR DE PRESIÓN");
  console.log("Proveedor seleccionado:", provider);
  console.log("Partido:", externalId);
  console.log("Equipo vigilado:", supportedSide);
  console.log("Intervalo:", POLL_MS / 1000, "segundos");
  console.log("Modo: DIAGNÓSTICO, SIN PUSH\n");

  let scan = 0;
  let lastAlertKey = "";
  let lastAlertAt = 0;

  while (true) {
    scan++;

    try {
      const matches = await getLiveMatches();

      const match = matches.find(item =>
        item.sources.some(source =>
          source.provider === provider &&
          source.externalId === externalId
        )
      );

      if (!match) {
        console.log(
          `[${scan}] Partido no encontrado en Live`
        );
      } else {
        const supportedName =
          supportedSide === "home"
            ? match.home.name
            : match.away.name;

        console.log(
          `\n[${scan}]`,
          new Date().toLocaleString("es-BO")
        );

        console.log(
          `${match.home.name} ` +
          `${match.home.goals ?? "-"}-` +
          `${match.away.goals ?? "-"} ` +
          `${match.away.name}`
        );

        console.log(
          "Minuto:",
          match.status.minute ?? "?"
        );

        console.log(
          "Vigilando:", supportedName
        );

        if (!isLive(match)) {
          console.log(
            "Partido fuera de estado Live"
          );
        } else {
          const observation =
            await observer.execute(
              match,
              supportedSide
            );

          console.log(
            "Fuente estadística:",
            observation.statisticsSource ?? "ninguna"
          );

          if (observation.detection.triggered) {
            const detection =
              observation.detection;

            const alertKey = [
              observation.matchKey,
              supportedSide,
              detection.severity,
              detection.evidence.score,
            ].join(":");

            /*
             * Evitar repetir el mismo
             * aviso en cada consulta.
             *
             * Solo para diagnóstico:
             * no sustituye MongoDB.
             */
            if (
              alertKey !== lastAlertKey ||
              Date.now() - lastAlertAt >
                20 * 60_000
            ) {
              console.log(
                "\n========== ALERTA =========="
              );
              console.log(detection.title);
              console.log(detection.body);

              console.log(
                JSON.stringify(
                  detection.evidence,
                  null,
                  2
                )
              );

              console.log(
                "============================\n"
              );

              lastAlertKey = alertKey;
              lastAlertAt = Date.now();
            } else {
              console.log(
                "Alerta repetida: omitida"
              );
            }
          } else {
            console.log(
              "Diagnóstico:",
              observation.detection.reason
            );
          }
        }
      }
    } catch (error) {
      console.error(
        "[LivePressureMonitor]",
        error instanceof Error
          ? error.message
          : error
      );
    }

    await new Promise<void>(resolve => {
      setTimeout(resolve, POLL_MS);
    });
  }
}

async function main(): Promise<void> {
  const command = process.argv[2];

  if (command === "list") {
    await listMatches();
    return;
  }

  if (command !== "watch") {
    throw new Error(
      "Uso: list | watch PROVIDER ID home|away"
    );
  }

  const provider = process.argv[3];
  const externalId = process.argv[4];
  const side = process.argv[5];

  if (
    (provider !== "flashscore" &&
      provider !== "sofascore") ||
    !externalId ||
    (side !== "home" && side !== "away")
  ) {
    throw new Error(
      "Uso: watch flashscore|sofascore ID home|away"
    );
  }

  await monitor(
    provider,
    externalId,
    side
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

