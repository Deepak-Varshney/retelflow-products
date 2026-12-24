import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export interface IRoomType {
  org: Types.ObjectId;
  name: string;
  code: string;
  description: string;
  amenities: string[];
  baseOccupancy: number;
  maxOccupancy: number;
  basePaise: number;
  weekendPaise: number;
  extraAdultPaise: number;
  extraChildPaise: number;
  sort: number;
  active: boolean;
}
export type RoomTypeDoc = HydratedDocument<IRoomType>;

const roomTypeSchema = new Schema<IRoomType>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    description: { type: String, default: "" },
    amenities: { type: [String], default: [] },
    baseOccupancy: { type: Number, required: true },
    maxOccupancy: { type: Number, required: true },
    basePaise: { type: Number, required: true },
    weekendPaise: { type: Number, required: true },
    extraAdultPaise: { type: Number, default: 0 },
    extraChildPaise: { type: Number, default: 0 },
    sort: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
roomTypeSchema.index({ org: 1, code: 1 }, { unique: true });

export default model<IRoomType>("RoomType", roomTypeSchema);
