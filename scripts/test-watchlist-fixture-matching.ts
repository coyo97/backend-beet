
import assert from "node:assert/strict";

import {
  matchFollowFixtures,
  type ReminderFollow,
  type FollowFixture,
} from "../src/modules/notifications/application/services/MatchFollowFixtures";

import {
  findDueWatchlistReminders,
} from "../src/modules/notifications/application/services/FindDueWatchlistReminders";

const now =
  new Date("2026-12-20T15:50:30Z");

const fixtures: FollowFixture[] = [
  {
    matchKey: "flashscore:match-001",
    kickoffAt:
      new Date("2026-12-20T16:00:00Z"),
    homeName: "Bayern München",
    awayName: "Borussia Dortmund",
    competitionName: "Bundesliga",
    country: "Alemania",
    sources: [
      {
        provider: "flashscore",
        externalId: "match-001",
      },
    ],
  },
];

const reminders = {
  minutesBefore: [10 as const],
  onLineupsConfirmed: false,
  mode: "per-match" as const,
};

const follows: ReminderFollow[] = [
  {
    id: "team-1",
    ownerId: "usuario-1",
    enabled: true,
    type: "team",
    target: {
      name: "Bayern München",
    },
    reminders,
  },
  {
    id: "league-1",
    ownerId: "usuario-1",
    enabled: true,
    type: "competition",
    target: {
      competition: "Bundesliga",
      country: "Alemania",
    },
    reminders,
  },
  {
    id: "country-1",
    ownerId: "usuario-2",
    enabled: true,
    type: "country",
    target: {
      country: "Alemania",
    },
    reminders,
  },
  {
    id: "wrong-team",
    ownerId: "usuario-3",
    enabled: true,
    type: "team",
    target: {
      name: "Real Madrid",
    },
    reminders,
  },
  {
    id: "disabled",
    ownerId: "usuario-4",
    enabled: false,
    type: "team",
    target: {
      name: "Bayern München",
    },
    reminders,
  },
];

const matched =
  matchFollowFixtures(follows, fixtures);

const due =
  findDueWatchlistReminders(
    matched,
    now
  );

console.log(
  JSON.stringify(due, null, 2)
);

assert.equal(matched.length, 3);
assert.equal(due.length, 2);

assert.ok(
  due.some(item =>
    item.ownerId === "usuario-1"
  )
);

assert.ok(
  due.some(item =>
    item.ownerId === "usuario-2"
  )
);

assert.ok(
  !due.some(item =>
    item.ownerId === "usuario-3" ||
    item.ownerId === "usuario-4"
  )
);

console.log(
  "PASS: follow matching, owners and deduplication"
);

