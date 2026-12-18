
import {
  createHash,
} from "node:crypto";

import {
  WatchlistReminderDeliveryModel,
  type WatchlistDeliveryStatus,
} from "../../infrastructure/database/models/WatchlistReminderDeliveryModel";

export interface WatchlistDeliveryIdentity {
  ownerId: string;
  matchKey: string;
  kickoffAt: Date;
  windowMinutes: number;
  expoPushToken: string;
}

function hash(value: string): string {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

export function watchlistDeliveryKey(
  input: WatchlistDeliveryIdentity
): string {
  return hash(JSON.stringify([
    input.ownerId,
    input.matchKey,
    input.kickoffAt.toISOString(),
    input.windowMinutes,
    input.expoPushToken,
  ]));
}

export class ClaimWatchlistReminderDelivery {
  public async claim(
    input: WatchlistDeliveryIdentity
  ): Promise<string | null> {
    const id = watchlistDeliveryKey(input);

    const tokenHash = hash(
      input.expoPushToken
    );

    try {
      await WatchlistReminderDeliveryModel.create({
        _id: id,
        ownerId: input.ownerId,
        matchKey: input.matchKey,
        kickoffAt: input.kickoffAt,
        windowMinutes: input.windowMinutes,
        tokenHash,
        status: "claimed",
        expiresAt: new Date(
          input.kickoffAt.getTime() +
          48 * 60 * 60 * 1000
        ),
      });

      return id;
    } catch (error) {
      const code =
        (error as { code?: number })?.code;

      if (code === 11000) {
        return null;
      }

      throw error;
    }
  }

  public async complete(
    id: string,
    status: WatchlistDeliveryStatus
  ): Promise<void> {
    await WatchlistReminderDeliveryModel
      .updateOne(
        {
          _id: id,
          status: "claimed",
        },
        {
          $set: {
            status,
          },
        }
      )
      .exec();
  }
  public async cancel(
  id: string
): Promise<void> {
  await WatchlistReminderDeliveryModel
    .deleteOne({
      _id: id,
      status: "claimed",
    })
    .exec();
}
}

