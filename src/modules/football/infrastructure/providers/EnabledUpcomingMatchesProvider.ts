
import type {
  LiveMatch,
} from "../../domain/entities/LiveMatch";

import type {
  UpcomingMatchProvider,
} from "../../domain/providers/UpcomingMatchProvider";

export type UpcomingProviderId =
  | "flashscore"
  | "sofascore";

export interface ConfiguredUpcomingProvider {
  id: UpcomingProviderId;
  provider: UpcomingMatchProvider;
}

type EnabledReader = (
  id: UpcomingProviderId
) => boolean | Promise<boolean>;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/*
 * Solo fusionar partidos con:
 * - mismo inicio
 * - mismos equipos
 * - misma competición
 * - mismo país
 *
 * No fusionar por puntuación
 * ni por coincidencias aproximadas.
 */
function fixtureIdentity(
  match: LiveMatch
): string {
  const kickoff = Date.parse(match.kickoffAt);

  if (!Number.isFinite(kickoff)) {
    return match.sources
      .map(source =>
        `${source.provider}:${source.externalId}`
      )
      .sort()
      .join("|");
  }

  return JSON.stringify([
    kickoff,
    normalize(match.competition.country),
    normalize(match.competition.name),
    normalize(match.home.name),
    normalize(match.away.name),
  ]);
}

export class EnabledUpcomingMatchesProvider
  implements UpcomingMatchProvider {

  constructor(
    private readonly providers:
      ConfiguredUpcomingProvider[],
    private readonly isEnabled:
      EnabledReader
  ) {}

  public async getUpcomingMatches():
    Promise<LiveMatch[]> {

    const active: ConfiguredUpcomingProvider[] =
      [];

    for (const entry of this.providers) {
      /*
       * Si no podemos verificar que
       * está habilitado, no consultarlo.
       */
      try {
        if (await this.isEnabled(entry.id)) {
          active.push(entry);
        }
      } catch (error) {
        console.warn(
          "[UpcomingProviders] settings failed",
          entry.id,
          error instanceof Error
            ? error.message
            : String(error)
        );
      }
    }

    if (active.length === 0) {
      console.warn(
        "[UpcomingProviders] no enabled providers"
      );

      return [];
    }

    const results = await Promise.allSettled(
      active.map(entry =>
        entry.provider.getUpcomingMatches()
      )
    );

    const merged =
      new Map<string, LiveMatch>();

    let successfulProviders = 0;

    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      const entry = active[index];

      if (result.status === "rejected") {
        console.warn(
          "[UpcomingProviders] failed",
          entry.id,
          result.reason
        );

        continue;
      }

      successfulProviders++;

      for (const match of result.value) {
        const key = fixtureIdentity(match);

        if (!key) {
          continue;
        }

        const existing = merged.get(key);

        if (!existing) {
          merged.set(key, {
            ...match,
            sources: [...match.sources],
          });

          continue;
        }

        /*
         * Conservar IDs de ambos
         * proveedores cuando se
         * identifica el mismo encuentro.
         */
        const known = new Set(
          existing.sources.map(source =>
            `${source.provider}:${source.externalId}`
          )
        );

        for (const source of match.sources) {
          const sourceKey =
            `${source.provider}:${source.externalId}`;

          if (!known.has(sourceKey)) {
            existing.sources.push(source);
            known.add(sourceKey);
          }
        }
      }
    }

    if (successfulProviders === 0) {
      throw new Error(
        "All enabled upcoming providers failed"
      );
    }

    return [...merged.values()];
  }
}

