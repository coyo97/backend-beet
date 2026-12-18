
import type {
  MatchStatistics,
  MatchStatisticMetric,
} from "../../../football/domain/entities/MatchStatistics";

export type PressureStatisticsValidation =
  | {
      usable: true;
      reason: "OK";
    }
  | {
      usable: false;
      reason: string;
    };

const METRICS = {
  shots: [
    "goal_attempts",
    "total_shots",
    "shots",
  ],
  shotsOnTarget: [
    "shots_on_target",
    "shots_on_goal",
    "shots_on_goal_attempts",
  ],
  corners: [
    "corners",
    "corner_kicks",
  ],
} as const;

function findMetric(
  statistics: MatchStatistics,
  keys: readonly string[]
): MatchStatisticMetric | undefined {
  return statistics.metrics.find(
    metric =>
      keys.includes(
        metric.key.trim().toLowerCase()
      )
  );
}

function validCounter(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

export function validatePressureStatistics(
  statistics: MatchStatistics
): PressureStatisticsValidation {
  if (statistics.period !== "all") {
    return {
      usable: false,
      reason: "Statistics are not overall",
    };
  }

  const shots = findMetric(
    statistics,
    METRICS.shots
  );

  const shotsOnTarget = findMetric(
    statistics,
    METRICS.shotsOnTarget
  );

  const corners = findMetric(
    statistics,
    METRICS.corners
  );

  if (!shots) {
    return {
      usable: false,
      reason: "Missing total shots",
    };
  }

  if (!shotsOnTarget) {
    return {
      usable: false,
      reason: "Missing shots on target",
    };
  }

  if (!corners) {
    return {
      usable: false,
      reason: "Missing corners",
    };
  }

  for (const side of ["home", "away"] as const) {
    const total = shots[side].numeric;
    const target = shotsOnTarget[side].numeric;
    const cornerCount = corners[side].numeric;

    if (
      !validCounter(total) ||
      !validCounter(target) ||
      !validCounter(cornerCount)
    ) {
      return {
        usable: false,
        reason:
          `Invalid numeric statistics for ${side}`,
      };
    }

    /*
     * Un subconjunto no puede superar
     * el total al que pertenece.
     */
    if (target > total) {
      return {
        usable: false,
        reason:
          `Shots on target exceed total shots for ${side}`,
      };
    }
  }

  return {
    usable: true,
    reason: "OK",
  };
}

