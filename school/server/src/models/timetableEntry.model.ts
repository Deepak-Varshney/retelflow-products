import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface ITimetableEntry {
  org: Types.ObjectId;
  section: Types.ObjectId;
  /** 1 = Monday to 7 = Sunday. */
  weekday: number;
  period: number;
  subject: Types.ObjectId;
  teacher: Types.ObjectId;
  room: string;
  active: boolean;
}

const timetableEntrySchema = new Schema<ITimetableEntry>(
  {
    org: { type: Id, ref: "Org", required: true },
    section: { type: Id, ref: "Section", required: true },
    weekday: { type: Number, required: true, min: 1, max: 7 },
    period: { type: Number, required: true },
    subject: { type: Id, ref: "Subject", required: true },
    teacher: { type: Id, ref: "Staff", required: true },
    room: { type: String, default: "", trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
timetableEntrySchema.index({ org: 1, section: 1, weekday: 1, period: 1 }, { unique: true, partialFilterExpression: { active: true } });
timetableEntrySchema.index({ org: 1, teacher: 1, weekday: 1, period: 1 }, { unique: true, partialFilterExpression: { active: true } });
timetableEntrySchema.index({ org: 1, room: 1, weekday: 1, period: 1 }, { unique: true, partialFilterExpression: { active: true, room: { $gt: "" } } });

export default model<ITimetableEntry>("TimetableEntry", timetableEntrySchema);
