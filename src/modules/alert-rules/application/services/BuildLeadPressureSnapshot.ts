
import type {
  LiveMatch,
} from "../../../football/domain/entities/LiveMatch";

import type {
  PressureSnapshot,
} from "./DetectLeadUnderPressure";

type MatchFrame = Pick<
  LiveMatch,
  "home" | "away" | "status"
>;

interface StatisticMetric {
  key: string;
  home: { numeric: number | null };
  away: { numeric: number | null };
}

interface StatisticsInput {
  metrics: readonly StatisticMetric[];
}

interface BuildInput {
  matchKey: string;
  statsSource: string;
  match: MatchFrame;
  statistics: StatisticsInput;
  observedAt?: Date;
}

const LIVE_STATUSES = new Set([
  "LIVE",
  "1H",
  "2H",
  "ET",
  "ET1",
  "ET2",
]);

function getMetric(
  statistics: StatisticsInput,
  aliases: readonly string[]
): {
  home: number | null;
  away: number | null;
} {
  const metric = statistics.metrics.find(
    item => aliases.includes(
      item.key.toLowerCase().trim()
    )
  );

  if (!metric) {
    return { home: null, away: null };
  }

  const valid = (value: number | null) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0;

  return {
    home: valid(metric.home.numeric)
      ? metric.home.numeric
      : null,

    away: valid(metric.away.numeric)
      ? metric.away.numeric
      : null,
  };
}

export function buildLeadPressureSnapshot({
  matchKey,
  statsSource,
  match,
  statistics,
  observedAt = new Date(),
}: BuildInput): PressureSnapshot | null {
  if (
    !matchKey.trim() ||
    !statsSource.trim() ||
    !Number.isFinite(observedAt.getTime())
  ) {
    return null;
  }

  const minute = match.status.minute;

  if (
    !LIVE_STATUSES.has(
      match.status.short.toUpperCase()
    ) ||
    typeof minute !== "number" ||
    !Number.isFinite(minute) ||
    minute < 0
  ) {
    return null;
  }

  const homeGoals = match.home.goals;
  const awayGoals = match.away.goals;

  if (
    homeGoals === null ||
    awayGoals === null ||
    !Number.isInteger(homeGoals) ||
    !Number.isInteger(awayGoals) ||
    homeGoals < 0 ||
    awayGoals < 0
  ) {
    return null;
  }

  const shots = getMetric(statistics, [
    "goal_attempts",
    "total_shots",
    "shots",
  ]);

  const shotsOnTarget = getMetric(statistics, [
    "shots_on_target",
    "shots_on_goal",
    "shots_on_goal_attempts",
  ]);

  const corners = getMetric(statistics, [
    "corner_kicks",
    "corners",
  ]);

  return {
    matchKey,
    statsSource,
    observedAt: observedAt.toISOString(),
    minute,
    status: "LIVE",

    home: {
      name: match.home.name,
      goals: homeGoals,
      stats: {
        shots: shots.home,
        shotsOnTarget: shotsOnTarget.home,
        corners: corners.home,
      },
    },

    away: {
      name: match.away.name,
      goals: awayGoals,
      stats: {
        shots: shots.away,
        shotsOnTarget: shotsOnTarget.away,
        corners: corners.away,
      },
    },
  };
}

