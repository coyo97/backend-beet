
import mongoose, {
  Schema,
  type Document,
} from "mongoose";

export type ActiveBetSide = "home" | "away";

export type ActiveBetSource = {
  provider: "flashscore" | "sofascore";
  externalId: string;
};

export interface ActiveBetWatchDocument extends Document {
  ownerId: string;
  matchKey: string;

  sources: ActiveBetSource[];

  supportedSide: ActiveBetSide;

  homeName: string;
  awayName: string;

  status: "active" | "closed";

  expiresAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

const SourceSchema = new Schema<ActiveBetSource>(
  {
    provider: {
      type: String,
      required: true,
      enum: ["flashscore", "sofascore"],
    },
    externalId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const ActiveBetWatchSchema =
  new Schema<ActiveBetWatchDocument>(
    {
      ownerId: {
        type: String,
        required: true,
        index: true,
      },

      matchKey: {
        type: String,
        required: true,
      },

      sources: {
        type: [SourceSchema],
        required: true,
      },

      supportedSide: {
        type: String,
        enum: ["home", "away"],
        required: true,
      },

      homeName: {
        type: String,
        required: true,
        trim: true,
      },

      awayName: {
        type: String,
        required: true,
        trim: true,
      },

      status: {
        type: String,
        enum: ["active", "closed"],
        default: "active",
        required: true,
      },

      expiresAt: {
        type: Date,
        required: true,
      },
    },
    {
      collection: "active_bet_watches",
      timestamps: true,
    }
  );

/*
 * Un usuario no debe crear dos
 * registros para la misma identidad
 * principal de partido.
 *
 * Otros usuarios sí pueden seguirlo.
 */
ActiveBetWatchSchema.index(
  {
    ownerId: 1,
    matchKey: 1,
  },
  {
    unique: true,
  }
);

ActiveBetWatchSchema.index({
  status: 1,
  expiresAt: 1,
});

export const ActiveBetWatchModel =
  (
    mongoose.models.ActiveBetWatch as
      mongoose.Model<ActiveBetWatchDocument> | undefined
  ) ??
  mongoose.model<ActiveBetWatchDocument>(
    "ActiveBetWatch",
    ActiveBetWatchSchema
  );

