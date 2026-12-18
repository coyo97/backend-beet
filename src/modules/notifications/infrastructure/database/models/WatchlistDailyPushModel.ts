
import mongoose, {
  Schema,
  type Model,
} from "mongoose";

export interface WatchlistDailyPush {
  _id: string;
  count: number;
  expiresAt: Date;
}

const schema = new Schema<WatchlistDailyPush>(
  {
    _id: {
      type: String,
      required: true,
    },

    count: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: "watchlist_daily_push",
  }
);

schema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

export const WatchlistDailyPushModel =
  (
    mongoose.models.WatchlistDailyPush as
      Model<WatchlistDailyPush> | undefined
  ) ??
  mongoose.model<WatchlistDailyPush>(
    "WatchlistDailyPush",
    schema
  );

