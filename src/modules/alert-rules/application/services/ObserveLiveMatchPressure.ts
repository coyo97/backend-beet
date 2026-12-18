
import type {
  LiveMatch,
  MatchSource,
} from "../../../football/domain/entities/LiveMatch";

import {
  validatePressureStatistics,
} from "./ValidatePressureStatistics";

import type {
  GetMatchStatistics,
} from "../../../football/application/use-cases/GetMatchStatistics";

import {
  buildLeadPressureSnapshot,
} from "./BuildLeadPressureSnapshot";

import {
  LeadPressureHistory,
} from "./LeadPressureHistory";

import type {
  PressureDetection,
  SupportedSide,
} from "./DetectLeadUnderPressure";

export interface LivePressureObservation {
  matchKey: string | null;
  statisticsSource: string | null;
  observed: boolean;
  detection: PressureDetection;
}

function unavailable(
  reason: string,
  matchKey: string | null = null,
  statisticsSource: string | null = null
): LivePressureObservation {
  return {
    matchKey,
    statisticsSource,
    observed: false,
    detection: {
      triggered: false,
      reason,
    },
  };
}

const LIVE_STATUSES = new Set([
  "LIVE",
  "1H",
  "2H",
  "ET",
  "ET1",
  "ET2",
]);

function supportedSource(
  source: MatchSource
): boolean {
  if (!source.externalId.trim()) {
    return false;
  }

  if (source.provider === "flashscore") {
    return true;
  }

  if (source.provider === "sofascore") {
    const id = Number(source.externalId);

    return (
      /^\d+$/.test(source.externalId) &&
      Number.isSafeInteger(id) &&
      id > 0
    );
  }

  return false;
}

export class ObserveLiveMatchPressure {
  constructor(
    private readonly statisticsReader:
      Pick<GetMatchStatistics, "execute">,

    private readonly history =
      new LeadPressureHistory()
  ) {}

  public async execute(
    match: LiveMatch,
    supportedSide: SupportedSide,
    now = new Date()
  ): Promise<LivePressureObservation> {

    if (
      !LIVE_STATUSES.has(
        match.status.short.toUpperCase()
      )
    ) {
      return unavailable("Match is not live");
    }

    /*
     * Preferimos Flashscore para
     * conservar el comportamiento
     * que ya teníamos.
     *
     * Si falla o no tiene las
     * estadísticas necesarias,
     * intentamos Sofascore.
     *
     * Máximo: dos fuentes distintas.
     */
    const candidates = match.sources
      .filter(supportedSource)
      .sort((a, b) => {
        const priority = (
          source: MatchSource
        ) =>
          source.provider === "flashscore"
            ? 0
            : 1;

        return priority(a) - priority(b);
      });

    const sources = [
      ...new Map(
        candidates.map(source => [
          `${source.provider}:${source.externalId}`,
          source,
        ])
      ).values(),
    ].slice(0, 2);

    if (sources.length === 0) {
      return unavailable(
        "No compatible statistics source"
      );
    }

    let lastReason =
      "No usable statistics available";

    for (const source of sources) {
      const matchKey =
        `${source.provider}:${source.externalId}`;

      try {
        const blocks =
          await this.statisticsReader.execute(
            source
          );

        const overall = blocks.find(
          block =>
            block.period === "all" &&
            block.source.provider ===
              source.provider &&
            block.source.externalId ===
              source.externalId
        );

        if (!overall) {
          lastReason =
            `No overall statistics from ${source.provider}`;

          continue;
        }
		
		/*
 * No registrar muestras parciales
 * como observaciones válidas.
 */
const quality =
  validatePressureStatistics(overall);

if (!quality.usable) {
  lastReason =
    `${source.provider}: ${quality.reason}`;

  console.log(
    "[LivePressure] incomplete statistics",
    matchKey,
    quality.reason
  );

  continue;
}

        const snapshot =
          buildLeadPressureSnapshot({
            matchKey,
            statsSource: source.provider,
            match,
            statistics: overall,
            observedAt: now,
          });

        if (!snapshot) {
          lastReason =
            "Invalid live statistics snapshot";

          continue;
        }

        /*
         * Nuestro detector inicial
         * necesita estos tres datos
         * por cada equipo.
         */
        const counters = [
          snapshot.home.stats.shots,
          snapshot.home.stats.shotsOnTarget,
          snapshot.home.stats.corners,

          snapshot.away.stats.shots,
          snapshot.away.stats.shotsOnTarget,
          snapshot.away.stats.corners,
        ];

        if (
          counters.some(
            value => value === null
          )
        ) {
          lastReason =
            `Incomplete statistics from ${source.provider}`;

          continue;
        }

        /*
         * El historial queda separado
         * por proveedor y partido.
         */
        this.history.record(snapshot);

        const detection =
          this.history.evaluate(
            matchKey,
            source.provider,
            supportedSide,
            now
          );

        return {
          matchKey,
          statisticsSource: source.provider,
          observed: true,
          detection,
        };
      } catch (error) {
        lastReason =
          error instanceof Error
            ? error.message
            : "Statistics request failed";

        console.warn(
          "[LivePressure] provider failed",
          matchKey,
          lastReason
        );
      }
    }

    return unavailable(lastReason);
  }
}

