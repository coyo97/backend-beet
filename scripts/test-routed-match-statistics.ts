
import type {
  MatchSource,
} from "../src/modules/football/domain/entities/LiveMatch";

import type {
  MatchStatistics,
} from "../src/modules/football/domain/entities/MatchStatistics";

import type {
  MatchStatisticsProvider,
} from "../src/modules/football/domain/providers/MatchStatisticsProvider";

import {
  RoutedMatchStatisticsProvider,
} from "../src/modules/football/infrastructure/providers/RoutedMatchStatisticsProvider";

const calls: string[] = [];

function makeProvider(
  name: "flashscore" | "sofascore"
): MatchStatisticsProvider {
  return {
    supports(source: MatchSource) {
      return source.provider === name;
    },

    async getStatistics(
      source: MatchSource
    ): Promise<MatchStatistics[]> {
      calls.push(
        `${name}:${source.externalId}`
      );

      return [{
        source,
        period: "all",
        metrics: [],
      }];
    },
  };
}

const router =
  new RoutedMatchStatisticsProvider([
    makeProvider("flashscore"),
    makeProvider("sofascore"),
  ]);

async function main() {
  await router.getStatistics({
    provider: "flashscore",
    externalId: "FLASH123",
  });

  await router.getStatistics({
    provider: "sofascore",
    externalId: "987654",
  });

  await router.getStatistics({
    provider: "fotmob",
    externalId: "OTHER123",
  });

  console.log(calls);

  if (
    calls.length !== 2 ||
    calls[0] !== "flashscore:FLASH123" ||
    calls[1] !== "sofascore:987654"
  ) {
    throw new Error(
      "Statistics providers were mixed"
    );
  }

  console.log(
    "PASS: correct statistics routing"
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

