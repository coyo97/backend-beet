
import type {
  MatchSource,
} from "../../../domain/entities/LiveMatch";

import type {
  MatchStatistics,
  MatchStatisticMetric,
  MatchStatisticValue,
} from "../../../domain/entities/MatchStatistics";

import type {
  MatchStatisticsProvider,
} from "../../../domain/providers/MatchStatisticsProvider";

import type {
  SofascoreSessionClient,
  SofascoreStatisticItem,
} from "./SofascoreSessionClient";

/*
 * Convertir nombres distintos
 * a las métricas que ya reconoce
 * Football Radar.
 */
const KEY_ALIASES: Record<string, string> = {
  goal_attempts: "goal_attempts",
  total_shots: "goal_attempts",
  shots: "goal_attempts",

  shots_on_target: "shots_on_target",
  shots_on_goal: "shots_on_target",
  shots_on_goal_attempts: "shots_on_target",

  corner_kicks: "corners",
  corners: "corners",

  expected_goals: "xg",
  expected_goals_xg: "xg",
  xg: "xg",

  dangerous_attacks: "dangerous_attacks",
  ball_possession: "possession",
  possession: "possession",
};

function normalizeKey(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .toLowerCase()
    .replace(/^_+|_+$/g, "");
}

function toValue(
  raw: unknown,
  preferredNumeric: unknown
): MatchStatisticValue {
  const display =
    typeof raw === "string" ||
    typeof raw === "number"
      ? raw
      : null;

  const candidate =
    typeof preferredNumeric === "number"
      ? preferredNumeric
      : display;

  let numeric: number | null = null;

  if (typeof candidate === "number") {
    numeric = Number.isFinite(candidate)
      ? candidate
      : null;
  } else if (typeof candidate === "string") {
    const clean = candidate
      .trim()
      .replace("%", "")
      .replace(",", ".");

    if (
      clean.length > 0 &&
      Number.isFinite(Number(clean))
    ) {
      numeric = Number(clean);
    }
  }

  return {
    raw: display,
    numeric,
  };
}

function toMetric(
  item: SofascoreStatisticItem
): MatchStatisticMetric | null {
  const originalKey =
    item.key ?? item.name;

  if (!originalKey) {
    return null;
  }

  const normalized =
    normalizeKey(originalKey);

  const key =
    KEY_ALIASES[normalized] ?? normalized;

  const home = toValue(
    item.home,
    item.homeValue
  );

  const away = toValue(
    item.away,
    item.awayValue
  );

  if (
    home.numeric === null &&
    away.numeric === null
  ) {
    return null;
  }

  return {
    key,
    label: item.name ?? originalKey,
    home,
    away,
  };
}

function mapPeriod(
  raw: string | undefined
): MatchStatistics["period"] {
  switch (raw?.toUpperCase()) {
    case "ALL":
      return "all";

    case "1ST":
      return "first-half";

    case "2ND":
      return "second-half";

    default:
      return "unknown";
  }
}

export class SofascoreMatchStatisticsProvider
  implements MatchStatisticsProvider {

  constructor(
    private readonly client:
      Pick<SofascoreSessionClient, "getStatistics">
  ) {}

  public supports(source: MatchSource): boolean {
    return (
      source.provider === "sofascore" &&
      /^\d+$/.test(source.externalId)
    );
  }

  public async getStatistics(
    source: MatchSource
  ): Promise<MatchStatistics[]> {

    if (!this.supports(source)) {
      return [];
    }

    const eventId =
      Number(source.externalId);

    if (
      !Number.isSafeInteger(eventId) ||
      eventId <= 0
    ) {
      return [];
    }

    const payload =
      await this.client.getStatistics(eventId);

    if (!Array.isArray(payload.statistics)) {
      return [];
    }

    const result: MatchStatistics[] = [];

    for (const block of payload.statistics) {
      const period =
        mapPeriod(block.period);

      if (period === "unknown") {
        continue;
      }

      const unique = new Map<
        string,
        MatchStatisticMetric
      >();

      for (const group of block.groups ?? []) {
        for (
          const item of group.statisticsItems ?? []
        ) {
          const metric = toMetric(item);

          if (!metric) {
            continue;
          }

          if (!unique.has(metric.key)) {
            unique.set(metric.key, metric);
          }
        }
      }

      if (unique.size === 0) {
        continue;
      }

      result.push({
        source,
        period,
        metrics: [...unique.values()],
      });
    }

    return result;
  }
}

