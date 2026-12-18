
import {
  SofascoreMatchStatisticsProvider,
} from "../src/modules/football/infrastructure/providers/sofascore-browser/SofascoreMatchStatisticsProvider";

const provider =
  new SofascoreMatchStatisticsProvider({
    async getStatistics(eventId: number) {
      if (eventId !== 12345) {
        throw new Error(
          "Unexpected event ID"
        );
      }

      return {
        statistics: [
          {
            period: "ALL",
            groups: [
              {
                groupName: "Match overview",
                statisticsItems: [
                  {
                    key: "totalShots",
                    name: "Total shots",
                    home: "9",
                    away: "13",
                    homeValue: 9,
                    awayValue: 13,
                  },
                  {
                    key: "shotsOnTarget",
                    name: "Shots on target",
                    home: "4",
                    away: "4",
                  },
                  {
                    key: "cornerKicks",
                    name: "Corner kicks",
                    home: "2",
                    away: "5",
                  },
                  {
                    key: "expectedGoals",
                    name: "Expected goals",
                    home: "0.82",
                    away: "1.51",
                  },
                ],
              },
            ],
          },
        ],
      };
    },
  });

async function main(): Promise<void> {
  const results =
    await provider.getStatistics({
      provider: "sofascore",
      externalId: "12345",
    });

  const all = results.find(
    block => block.period === "all"
  );

  if (!all) {
    throw new Error(
      "Overall statistics missing"
    );
  }

  console.table(
    all.metrics.map(metric => ({
      key: metric.key,
      home: metric.home.numeric,
      away: metric.away.numeric,
    }))
  );

  for (const key of [
    "goal_attempts",
    "shots_on_target",
    "corners",
    "xg",
  ]) {
    if (!all.metrics.some(metric => metric.key === key)) {
      throw new Error(
        `Missing normalized metric: ${key}`
      );
    }
  }

  console.log(
    "PASS: Sofascore statistics normalization"
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

