
import {
  detectLeadUnderPressure,
  type PressureSnapshot,
} from "../src/modules/alert-rules/application/services/DetectLeadUnderPressure";

const now = new Date();

const previous: PressureSnapshot = {
  matchKey: "test-team-a-team-b",
  statsSource: "sofascore",
  observedAt: new Date(
    now.getTime() - 10 * 60_000
  ).toISOString(),
  minute: 60,
  status: "LIVE",
  home: {
    name: "Equipo A",
    goals: 1,
    stats: {
      shots: 8,
      shotsOnTarget: 4,
      corners: 2,
    },
  },
  away: {
    name: "Equipo B",
    goals: 0,
    stats: {
      shots: 6,
      shotsOnTarget: 1,
      corners: 1,
    },
  },
};

const current: PressureSnapshot = {
  ...previous,
  observedAt: now.toISOString(),
  minute: 70,
  home: {
    name: "Equipo A",
    goals: 1,
    stats: {
      shots: 9,
      shotsOnTarget: 4,
      corners: 2,
    },
  },
  away: {
    name: "Equipo B",
    goals: 0,
    stats: {
      shots: 13,
      shotsOnTarget: 4,
      corners: 5,
    },
  },
};

const result = detectLeadUnderPressure(
  previous,
  current,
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
    "Expected strong pressure alert"
  );
}

const oppositeSide = detectLeadUnderPressure(
  previous,
  current,
  "away",
  now
);

if (oppositeSide.triggered) {
  throw new Error(
    "Should not warn for a non-leading team"
  );
}

console.log(
  "PASS: pressure detection and side filtering"
);

