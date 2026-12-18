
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

const now = new Date();

const source: MatchSource = {
  provider: "flashscore",
  externalId: "test-123",
};

function makeMatch(minute: number): LiveMatch {
  return {
    sources: [
      {
        provider: "sofascore",
        externalId: "sofa-999",
      },
      source,
    ],

    kickoffAt: now.toISOString(),

    status: {
      short: "2H",
      long: "Second half",
      minute,
    },

    competition: {
      id: "league-1",
      name: "Liga de prueba",
      country: "Test",
      logo: null,
      flag: null,
      season: null,
      round: null,
    },

    home: {
      id: "home",
      name: "Equipo A",
      logo: null,
      goals: 1,
      winner: null,
    },

    away: {
      id: "away",
      name: "Equipo B",
      logo: null,
      goals: 0,
      winner: null,
    },

    dataAvailability: {
      score: true,
      events: false,
      redCards: false,
      statistics: true,
      possession: false,
      shots: true,
      corners: true,
      lineups: false,
      odds: false,
    },
  };
}

function makeStatistics(
  homeShots: number,
  awayShots: number,
  homeTarget: number,
  awayTarget: number,
  homeCorners: number,
  awayCorners: number
): MatchStatistics {
  const metric = (
    key: string,
    home: number,
    away: number
  ) => ({
    key,
    label: key,
    home: {
      numeric: home,
      raw: home,
    },
    away: {
      numeric: away,
      raw: away,
    },
  });

  return {
    source,
    period: "all",
    metrics: [
      metric(
        "goal_attempts",
        homeShots,
        awayShots
      ),
      metric(
        "shots_on_target",
        homeTarget,
        awayTarget
      ),
      metric(
        "corners",
        homeCorners,
        awayCorners
      ),
    ],
  };
}

const samples = [
  makeStatistics(8, 6, 4, 1, 2, 1),
  makeStatistics(9, 13, 4, 4, 2, 5),
];

let requests = 0;

const reader = {
  async execute(
    receivedSource: MatchSource
  ): Promise<MatchStatistics[]> {
    if (
      receivedSource.provider !== "flashscore" ||
      receivedSource.externalId !== "test-123"
    ) {
      throw new Error(
        "Incorrect statistics source"
      );
    }

    const next = samples[requests];

    requests++;

    if (!next) {
      throw new Error(
        "Unexpected additional statistics request"
      );
    }

    return [next];
  },
};

const observer =
  new ObserveLiveMatchPressure(reader);

async function main() {
  const first = await observer.execute(
    makeMatch(60),
    "home",
    new Date(now.getTime() - 10 * 60_000)
  );

  if (
    !first.observed ||
    first.detection.triggered
  ) {
    throw new Error(
      "First observation must not trigger"
    );
  }

  const second = await observer.execute(
    makeMatch(70),
    "home",
    now
  );

  console.log(
    JSON.stringify(second, null, 2)
  );

  if (
    !second.observed ||
    !second.detection.triggered ||
    second.detection.severity !== "strong"
  ) {
    throw new Error(
      "Expected strong pressure detection"
    );
  }

  if (requests !== 2) {
    throw new Error(
      "Expected exactly two statistics requests"
    );
  }

  /*
   * Comprobar que sin ID Flashscore
   * no se realizan consultas incorrectas.
   */
  const sofaOnly = {
    ...makeMatch(72),
    sources: [
      {
        provider: "sofascore" as const,
        externalId: "sofa-999",
      },
    ],
  };

  const skipped = await observer.execute(
    sofaOnly,
    "home",
    now
  );

  if (skipped.observed || requests !== 2) {
    throw new Error(
      "Sofascore-only match should be skipped"
    );
  }

  console.log(
    "PASS: real-service contract, source isolation and pressure detection"
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

