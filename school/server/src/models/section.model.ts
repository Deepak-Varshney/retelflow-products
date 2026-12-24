import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const SECTION_STATUSES = ["active", "closed"] as const;

export interface ISection {
  org: Types.ObjectId;
  year: Types.ObjectId;
  level: Types.ObjectId;
  name: string;
  classTeacher: Types.ObjectId | null;
  room: string;
  capacity: number;
  status: (typeof SECTION_STATUSES)[number];
}

const sectionSchema = new Schema<ISection>(
  {
    org: { type: Id, ref: "Org", required: true },
    year: { type: Id, ref: "AcademicYear", required: true },
    level: { type: Id, ref: "Level", required: true },
    name: { type: String, required: true, trim: true },
    classTeacher: { type: Id, ref: "Staff", default: null },
    room: { type: String, default: "", trim: true },
    capacity: { type: Number, default: 40 },
    status: { type: String, enum: SECTION_STATUSES, default: "active" },
  },
  { timestamps: true },
);
sectionSchema.index({ org: 1, year: 1, level: 1, name: 1 }, { unique: true });
sectionSchema.index({ org: 1, status: 1 });
sectionSchema.index({ org: 1, classTeacher: 1 });

export default model<ISection>("Section", sectionSchema);
