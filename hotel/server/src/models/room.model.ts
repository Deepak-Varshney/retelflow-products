import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { HK_STATES, type HkState } from "../config/enums";

export interface IRoom {
  org: Types.ObjectId;
  number: string;
  floor: string;
  type: Types.ObjectId;
  hk: HkState;
  /** Set only at check-in, and only while empty, so one room never holds two stays. */
  currentStay: Types.ObjectId | null;
  note: string;
  sort: number;
  active: boolean;
}
export type RoomDoc = HydratedDocument<IRoom>;

const roomSchema = new Schema<IRoom>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    floor: { type: String, default: "" },
    type: { type: Schema.Types.ObjectId, ref: "RoomType", required: true },
    hk: { type: String, enum: HK_STATES, default: "dirty" },
    currentStay: { type: Schema.Types.ObjectId, ref: "Stay", default: null },
    note: { type: String, default: "" },
    sort: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
roomSchema.index({ org: 1, number: 1 }, { unique: true });
roomSchema.index({ org: 1, type: 1, active: 1 });

export default model<IRoom>("Room", roomSchema);
