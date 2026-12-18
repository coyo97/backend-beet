
import mongoose from "mongoose";

import {
  WatchlistItemModel,
} from "../../../watchlist/infrastructure/database/models/WatchlistItemModel";

import {
  matchFollowFixtures,
  type FollowFixture,
  type ReminderFollow,
} from "./MatchFollowFixtures";

import {
  findDueWatchlistReminders,
  type DueWatchlistReminder,
} from "./FindDueWatchlistReminders";

/*
 * Este servicio recibe un catálogo
 * de próximos partidos ya obtenido.
 *
 * No realiza scraping adicional.
 */
export async function loadDueWatchlistReminders(
  fixtures: readonly FollowFixture[],
  now = new Date()
): Promise<DueWatchlistReminder[]> {

  if (fixtures.length === 0) {
    return [];
  }

  const documents =
    await WatchlistItemModel.find({
      enabled: true,

      ownerId: {
        $type: "objectId",
      },

      type: {
        $in: [
          "team",
          "competition",
          "country",
          "match",
        ],
      },

      reminders: {
        $ne: null,
      },

      "reminders.mode": "per-match",
    })
      .select({
        ownerId: 1,
        type: 1,
        enabled: 1,
        target: 1,
        reminders: 1,
      })
      .lean()
      .exec();

  const follows: ReminderFollow[] =
    documents
      .filter(document =>
        mongoose.isValidObjectId(
          document.ownerId
        )
      )
      .map(document => ({
        id: String(document._id),
        ownerId: String(document.ownerId),
        enabled: document.enabled,
        type: document.type,
        target: document.target,
        reminders:
          document.reminders ?? null,
      }));

  const matched =
    matchFollowFixtures(
      follows,
      fixtures
    );

  return findDueWatchlistReminders(
    matched,
    now
  );
}

