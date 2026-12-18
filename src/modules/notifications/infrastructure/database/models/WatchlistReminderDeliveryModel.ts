
import mongoose, {
  Schema,
  type Model,
} from "mongoose";

export type WatchlistDeliveryStatus =
  | "claimed"
  | "accepted"
  | "rejected"
  | "unknown";

export interface WatchlistReminderDelivery {
  _id: string;

  ownerId: string;
  matchKey: string;

  kickoffAt: Date;
  windowMinutes: number;

  tokenHash: string;

  status: WatchlistDeliveryStatus;

  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

const schema =
  new Schema<WatchlistReminderDelivery>(
    {
      _id: {
        type: String,
        required: true,
      },

      ownerId: {
        type: String,
        required: true,
        index: true,
      },

      matchKey: {
        type: String,
        required: true,
      },

      kickoffAt: {
        type: Date,
        required: true,
      },

      windowMinutes: {
        type: Number,
        required: true,
      },

      tokenHash: {
        type: String,
        required: true,
      },

      status: {
        type: String,
        enum: [
          "claimed",
          "accepted",
          "rejected",
          "unknown",
        ],
        default: "claimed",
      },

      expiresAt: {
        type: Date,
        required: true,
      },
    },
    {
      timestamps: true,
      collection:
        "watchlist_reminder_deliveries",
    }
  );

/*
 * Borrado automático después
 * del período de retención.
 *
 * MongoDB ejecuta TTL de forma
 * asíncrona, no al segundo exacto.
 */
schema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

export const WatchlistReminderDeliveryModel =
  (
    mongoose.models
      .WatchlistReminderDelivery as
        Model<WatchlistReminderDelivery>
        | undefined
  ) ??
  mongoose.model<WatchlistReminderDelivery>(
    "WatchlistReminderDelivery",
    schema
  );

