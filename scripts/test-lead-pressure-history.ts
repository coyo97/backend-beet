
import {
  buildLeadPressureSnapshot,
} from "../src/modules/alert-rules/application/services/BuildLeadPressureSnapshot";

import {
  LeadPressureHistory,
} from "../src/modules/alert-rules/application/services/LeadPressureHistory";

import type {
  LiveMatch,
} from "../src/modules/football/domain/entities/LiveMatch";

type MatchFrame = Pick<
  LiveMatch,
  "home" | "away" | "status"
>;

const now = new Date();

function makeMatch(
  minute: number
): MatchFrame {
  return {
    status: {
      short: "2H",
      long: "Second half",
      minute,
    },
    home: {
      id: "a",
      name: "Equipo A",
      logo: null,
      goals: 1,
      winner: null,
    },
    away: {
      id: "b",
      name: "Equipo B",
      logo: null,
      goals: 0,
      winner: null,
    },
  };
}

function makeStatistics(
  shotsHome: number,
  shotsAway: number,
  targetHome: number,
  targetAway: number,
  cornersHome: number,
  cornersAway: number
) {
  return {
    metrics: [
      {
        key: "goal_attempts",
        home: { numeric: shotsHome },
        away: { numeric: shotsAway },
      },
      {
        key: "shots_on_target",
        home: { numeric: targetHome },
        away: { numeric: targetAway },
      },
      {
        key: "corners",
        home: { numeric: cornersHome },
        away: { numeric: cornersAway },
      },
    ],
  };
}

const previous =
  buildLeadPressureSnapshot({
    matchKey: "test-a-b",
    statsSource: "flashscore",
    match: makeMatch(60),
    statistics: makeStatistics(
      8, 6,
      4, 1,
      2, 1
    ),
    observedAt: new Date(
      now.getTime() - 10 * 60_000
    ),
  });

const current =
  buildLeadPressureSnapshot({
    matchKey: "test-a-b",
    statsSource: "flashscore",
    match: makeMatch(70),
    statistics: makeStatistics(
      9, 13,
      4, 4,
      2, 5
    ),
    observedAt: now,
  });

if (!previous || !current) {
  throw new Error(
    "Could not build pressure snapshots"
  );
}

const history = new LeadPressureHistory();

history.record(previous);
history.record(current);

const result = history.evaluate(
  "test-a-b",
  "flashscore",
  "home",
  now
);

console.log(
  JSON.stringify(result, null, 2)
);

if (
  !result.triggered ||
  result.severity !== "strong"
) {
  throw new Error(
    "Expected strong lead pressure"
  );
}

const missingSource = history.evaluate(
  "test-a-b",
  "sofascore",
  "home",
  now
);

if (missingSource.triggered) {
  throw new Error(
    "Different sources must not be mixed"
  );
}

console.log(
  "PASS: snapshots, history and provider isolation"
);

