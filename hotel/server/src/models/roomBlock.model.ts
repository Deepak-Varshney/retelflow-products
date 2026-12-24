import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export interface IRoomBlock {
  org: Types.ObjectId;
  room: Types.ObjectId;
  from: string;
  /** Not included. */
  to: string;
  reason: string;
  ticket: Types.ObjectId | null;
  status: "active" | "released";
  createdBy: Types.ObjectId | null;
  createdAt: Date;
}
export type RoomBlockDoc = HydratedDocument<IRoomBlock>;

const roomBlockSchema = new Schema<IRoomBlock>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    reason: { type: String, default: "" },
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", default: null },
    status: { type: String, enum: ["active", "released"], default: "active" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
roomBlockSchema.index({ org: 1, room: 1, from: 1 });

export default model<IRoomBlock>("RoomBlock", roomBlockSchema);
