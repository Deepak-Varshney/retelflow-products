import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const YEAR_STATUSES = ["planned", "active", "closed"] as const;

export interface IAcademicYear {
  org: Types.ObjectId;
  name: string;
  startDate: string;
  endDate: string;
  status: (typeof YEAR_STATUSES)[number];
}

const academicYearSchema = new Schema<IAcademicYear>(
  {
    org: { type: Id, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: YEAR_STATUSES, default: "planned" },
  },
  { timestamps: true },
);
academicYearSchema.index({ org: 1, name: 1 }, { unique: true });
academicYearSchema.index({ org: 1 }, { unique: true, partialFilterExpression: { status: "active" } });

export default model<IAcademicYear>("AcademicYear", academicYearSchema);
