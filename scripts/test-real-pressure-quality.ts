
import assert from "node:assert/strict";

import {
  readFileSync,
} from "node:fs";

import type {
  MatchStatistics,
} from "../src/modules/football/domain/entities/MatchStatistics";

import {
  validatePressureStatistics,
} from "../src/modules/alert-rules/application/services/ValidatePressureStatistics";

interface StatisticsResponse {
  provider: string;
  statistics: MatchStatistics[];
}

function inspect(
  filename: string,
  expectedUsable: boolean
): void {
  const payload = JSON.parse(
    readFileSync(filename, "utf8")
  ) as StatisticsResponse;

  const overall =
    payload.statistics.find(
      item => item.period === "all"
    );

  assert.ok(
    overall,
    `Missing overall statistics: ${filename}`
  );

  const result =
    validatePressureStatistics(overall);

  console.log({
    provider: payload.provider,
    metricCount: overall.metrics.length,
    usable: result.usable,
    reason: result.reason,
  });

  assert.equal(
    result.usable,
    expectedUsable
  );
}

inspect(
  "/tmp/fr-sofascore-stats.json",
  false
);

inspect(
  "/tmp/fr-flashscore-stats.json",
  true
);

console.log(
  "PASS: real statistics quality validation"
);

