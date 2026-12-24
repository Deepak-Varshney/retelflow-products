import { Schema, model, type HydratedDocument, type Types } from "mongoose";

/** One room on one night. The unique index is what makes double booking impossible. */
export interface IRoomNight {
  org: Types.ObjectId;
  room: Types.ObjectId;
  type: Types.ObjectId;
  date: string;
  kind: "stay" | "block";
  /** The Stay or RoomBlock that has the room. */
  holder: Types.ObjectId;
  /** Set while a booking is being made. Removed when it is confirmed. */
  expiresAt?: Date | null;
  createdAt: Date;
}
export type RoomNightDoc = HydratedDocument<IRoomNight>;

const roomNightSchema = new Schema<IRoomNight>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    type: { type: Schema.Types.ObjectId, ref: "RoomType", required: true },
    date: { type: String, required: true },
    kind: { type: String, enum: ["stay", "block"], required: true },
    holder: { type: Schema.Types.ObjectId, required: true },
    expiresAt: Date,
  },
  { timestamps: true },
);
roomNightSchema.index({ org: 1, room: 1, date: 1 }, { unique: true });
roomNightSchema.index({ org: 1, date: 1, type: 1 });
roomNightSchema.index({ org: 1, holder: 1 });
roomNightSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default model<IRoomNight>("RoomNight", roomNightSchema);
