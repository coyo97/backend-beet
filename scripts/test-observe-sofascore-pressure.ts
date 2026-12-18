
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

const sofa: MatchSource = {
  provider: "sofascore",
  externalId: "12345",
};

const flash: MatchSource = {
  provider: "flashscore",
  externalId: "ABC123",
};

function makeMatch(
  minute: number,
  withFlashscore: boolean
): LiveMatch {
  return {
    sources: withFlashscore
      ? [flash, sofa]
      : [sofa],

    kickoffAt: now.toISOString(),

    status: {
      short: "2H",
      long: "Second half",
      minute,
    },

    competition: {
      id: "league",
      name: "Liga de prueba",
      country: "Brasil",
      logo: null,
      flag: null,
      season: null,
      round: null,
    },

    home: {
      id: "team-a",
      name: "Equipo A",
      logo: null,
      goals: 1,
      winner: null,
    },

    away: {
      id: "team-b",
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
  source: MatchSource,
  second: boolean
): MatchStatistics {
  const metric = (
    key: string,
    home: number,
    away: number
  ) => ({
    key,
    label: key,
    home: { raw: home, numeric: home },
    away: { raw: away, numeric: away },
  });

  return {
    source,
    period: "all",
    metrics: second
      ? [
          metric("goal_attempts", 9, 13),
          metric("shots_on_target", 4, 4),
          metric("corners", 2, 5),
        ]
      : [
          metric("goal_attempts", 8, 6),
          metric("shots_on_target", 4, 1),
          metric("corners", 2, 1),
        ],
  };
}

async function runScenario(
  withFlashscore: boolean
): Promise<void> {
  const calls: string[] = [];
  let sofaReadNumber = 0;

  const reader = {
    async execute(
      source: MatchSource
    ): Promise<MatchStatistics[]> {
      calls.push(
        `${source.provider}:${source.externalId}`
      );

      if (source.provider === "flashscore") {
        // Sin estadísticas: debe usar Sofascore.
        return [];
      }

      if (source.provider !== "sofascore") {
        throw new Error("Unexpected provider");
      }

      sofaReadNumber++;

      return [
        makeStatistics(
          source,
          sofaReadNumber === 2
        ),
      ];
    },
  };

  const observer =
    new ObserveLiveMatchPressure(reader);

  const first = await observer.execute(
    makeMatch(60, withFlashscore),
    "home",
    new Date(
      now.getTime() - 10 * 60_000
    )
  );

  if (
    !first.observed ||
    first.detection.triggered
  ) {
    throw new Error(
      "First sample must only record statistics"
    );
  }

  const second = await observer.execute(
    makeMatch(70, withFlashscore),
    "home",
    now
  );

  console.log(
    JSON.stringify(second, null, 2)
  );

  if (
    !second.observed ||
    second.statisticsSource !== "sofascore" ||
    !second.detection.triggered ||
    second.detection.severity !== "strong"
  ) {
    throw new Error(
      "Expected strong Sofascore pressure"
    );
  }

  const expectedCalls =
    withFlashscore ? 4 : 2;

  if (
    calls.length !== expectedCalls ||
    sofaReadNumber !== 2
  ) {
    throw new Error(
      `Unexpected provider calls: ${calls.join(", ")}`
    );
  }

  console.log(
    withFlashscore
      ? "PASS: Flashscore fallback to Sofascore"
      : "PASS: Sofascore-only pressure detection"
  );
}

async function main(): Promise<void> {
  await runScenario(false);
  await runScenario(true);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

