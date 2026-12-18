
import assert from "node:assert/strict";

import {
  watchlistDeliveryKey,
} from "../src/modules/notifications/application/services/ClaimWatchlistReminderDelivery";

const input = {
  ownerId: "user-1",
  matchKey: "flashscore:match-001",
  kickoffAt:
    new Date("2026-12-20T16:00:00Z"),
  windowMinutes: 10,
  expoPushToken: "ExpoPushToken[test-1]",
};

const first = watchlistDeliveryKey(input);

assert.equal(
  first,
  watchlistDeliveryKey({ ...input })
);

assert.notEqual(
  first,
  watchlistDeliveryKey({
    ...input,
    ownerId: "user-2",
  })
);

assert.notEqual(
  first,
  watchlistDeliveryKey({
    ...input,
    windowMinutes: 30,
  })
);

assert.notEqual(
  first,
  watchlistDeliveryKey({
    ...input,
    expoPushToken: "ExpoPushToken[test-2]",
  })
);

console.log(
  "PASS: persistent delivery identity isolation"
);

