
import assert from "node:assert/strict";

import type {
  LiveMatch,
} from "../src/modules/football/domain/entities/LiveMatch";

import {
  EnabledUpcomingMatchesProvider,
} from "../src/modules/football/infrastructure/providers/EnabledUpcomingMatchesProvider";

function fixture(
  provider: "flashscore" | "sofascore",
  externalId: string
): LiveMatch {
  return {
    kickoffAt: "2026-12-20T16:00:00Z",

    status: {
      short: "NS",
      long: "Not Started",
      minute: null,
    },

    competition: {
      country: "Alemania",
      name: "Bundesliga",
    },

    home: {
      name: "Equipo A",
    },

    away: {
      name: "Equipo B",
    },

    sources: [
      {
        provider,
        externalId,
      },
    ],
  } as unknown as LiveMatch;
}

async function main(): Promise<void> {
  let flashscoreCalls = 0;
  let sofascoreCalls = 0;

  const flashscore = {
    async getUpcomingMatches() {
      flashscoreCalls++;

      return [
        fixture("flashscore", "FLASH-001"),
      ];
    },
  };

  const sofascore = {
    async getUpcomingMatches() {
      sofascoreCalls++;

      return [
        fixture("sofascore", "123456"),
      ];
    },
  };

  const providers = [
    {
      id: "flashscore" as const,
      provider: flashscore,
    },
    {
      id: "sofascore" as const,
      provider: sofascore,
    },
  ];

  /*
   * Solo Sofascore habilitado.
   */
  const sofaOnly =
    new EnabledUpcomingMatchesProvider(
      providers,
      id => id === "sofascore"
    );

  const first =
    await sofaOnly.getUpcomingMatches();

  assert.equal(flashscoreCalls, 0);
  assert.equal(sofascoreCalls, 1);
  assert.equal(first.length, 1);
  assert.equal(
    first[0].sources[0].provider,
    "sofascore"
  );

  /*
   * Ambos habilitados.
   * El mismo partido se fusiona.
   */
  const both =
    new EnabledUpcomingMatchesProvider(
      providers,
      () => true
    );

  const second =
    await both.getUpcomingMatches();

  assert.equal(second.length, 1);
  assert.equal(second[0].sources.length, 2);

  /*
   * Ambos deshabilitados.
   * No se consulta ninguno.
   */
  const disabled =
    new EnabledUpcomingMatchesProvider(
      providers,
      () => false
    );

  const beforeFlash = flashscoreCalls;
  const beforeSofa = sofascoreCalls;

  const third =
    await disabled.getUpcomingMatches();

  assert.equal(third.length, 0);
  assert.equal(flashscoreCalls, beforeFlash);
  assert.equal(sofascoreCalls, beforeSofa);

  console.log(
    "PASS: provider settings and fixture merging"
  );
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

