
import mongoose from "mongoose";

import {
  WatchlistDailyPushModel,
} from "../../infrastructure/database/models/WatchlistDailyPushModel";

const MAX_DAILY_DELIVERIES = 12;

function boliviaDay(date: Date): string {
  const parts = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: "America/La_Paz",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(date);

  const get = (type: string) =>
    parts.find(part => part.type === type)
      ?.value ?? "";

  return [
    get("year"),
    get("month"),
    get("day"),
  ].join("-");
}

export class ReserveWatchlistDailyNotification {
  public async tryReserve(
    ownerId: string,
    now = new Date()
  ): Promise<boolean> {
    if (!mongoose.isValidObjectId(ownerId)) {
      return false;
    }

    if (!Number.isFinite(now.getTime())) {
      throw new Error("Invalid reservation date");
    }

    const key = [
      ownerId.toLowerCase(),
      boliviaDay(now),
    ].join(":");

    const filter = {
      _id: key,
      count: {
        $lt: MAX_DAILY_DELIVERIES,
      },
    };

    const update = {
      $inc: {
        count: 1,
      },
      $setOnInsert: {
        expiresAt: new Date(
          now.getTime() + 72 * 60 * 60 * 1000
        ),
      },
    };

    try {
      const result =
        await WatchlistDailyPushModel
          .findOneAndUpdate(
            filter,
            update,
            {
              upsert: true,
              returnDocument: "after",
            }
          )
          .exec();

      return result !== null;
    } catch (error) {
      const code =
        (error as { code?: number })?.code;

      if (code !== 11000) {
        throw error;
      }

      /*
       * Si otro proceso creó la cuota
       * simultáneamente, intentar una
       * actualización sin upsert.
       */
      const result =
        await WatchlistDailyPushModel
          .findOneAndUpdate(
            filter,
            {
              $inc: {
                count: 1,
              },
            },
            {
              returnDocument: "after",
            }
          )
          .exec();

      return result !== null;
    }
  }
}

