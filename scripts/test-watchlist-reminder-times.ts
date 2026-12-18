
import assert from "node:assert/strict";

import {
  findDueWatchlistReminders,
} from "../src/modules/notifications/application/services/FindDueWatchlistReminders";

const now =
  new Date("2026-12-20T15:50:30Z");

const fixture = {
  ownerId: "user-1",
  watchlistId: "follow-team-1",
  matchKey: "match-example-1",

  kickoffAt:
    new Date("2026-12-20T16:00:00Z"),

  homeName: "Equipo A",
  awayName: "Equipo B",

  reminderMinutes: [
    1440, 60, 30, 15, 10, 0,
  ],
};

const due = findDueWatchlistReminders(
  [
    fixture,
    {
      ...fixture,
      watchlistId: "follow-league-1",
    },
  ],
  now
);

console.log(
  JSON.stringify(due, null, 2)
);

assert.equal(due.length, 1);
assert.equal(due[0].windowMinutes, 10);
assert.equal(due[0].ownerId, "user-1");
assert.equal(
  due[0].matchKey,
  "match-example-1"
);

const early = findDueWatchlistReminders(
  [fixture],
  new Date("2026-12-20T15:40:00Z")
);

assert.equal(
  early.some(item => item.windowMinutes === 10),
  false
);

const late = findDueWatchlistReminders(
  [fixture],
  new Date("2026-12-20T16:20:00Z")
);

assert.equal(late.length, 0);

console.log(
  "PASS: reminder timing and deduplication"
);

