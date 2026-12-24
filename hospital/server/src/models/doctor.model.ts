import { Schema, model, type Types } from "mongoose";
import { uniqueWhenSet } from "./clinicalParts";

export interface IDoctor {
  org: Types.ObjectId;
  name: string;
  user?: Types.ObjectId;
  qualification: string;
  department: string;
  regNo: string;
  regCouncil: string;
  tokenCode: string;
  room: string;
  opdFeePaise: number;
  followUpFeePaise: number;
  followUpDays: number;
  slotMinutes: number;
  schedule: { day: number; from: string; to: string }[];
  leaves: { date: string; reason: string }[];
  active: boolean;
  createdAt: Date;
}

const doctorSchema = new Schema<IDoctor>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    qualification: { type: String, default: "" },
    department: { type: String, default: "" },
    regNo: { type: String, required: true },
    regCouncil: { type: String, required: true },
    tokenCode: { type: String, required: true },
    room: { type: String, default: "" },
    opdFeePaise: { type: Number, default: 0, min: 0 },
    followUpFeePaise: { type: Number, default: 0, min: 0 },
    followUpDays: { type: Number, default: 7 },
    slotMinutes: { type: Number, default: 10, min: 5, max: 60 },
    schedule: [{ _id: false, day: { type: Number, min: 0, max: 6, required: true }, from: { type: String, required: true }, to: { type: String, required: true } }],
    leaves: [{ _id: false, date: { type: String, required: true }, reason: { type: String, default: "" } }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
doctorSchema.index({ org: 1, tokenCode: 1 }, { unique: true });
doctorSchema.index({ org: 1, user: 1 }, uniqueWhenSet("user"));

export default model<IDoctor>("Doctor", doctorSchema);
