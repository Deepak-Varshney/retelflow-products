import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const ENROLMENT_STATUSES = ["active", "promoted", "repeated", "completed", "left"] as const;
export const PROMOTION_ACTIONS = ["promote", "repeat", "complete"] as const;

export interface IEnrolment {
  org: Types.ObjectId;
  student: Types.ObjectId;
  year: Types.ObjectId;
  section: Types.ObjectId;
  rollNo: number | null;
  status: (typeof ENROLMENT_STATUSES)[number];
  electives: Types.ObjectId[];
  from: string;
  to: string | null;
  next: { action: (typeof PROMOTION_ACTIONS)[number]; year: Types.ObjectId | null; section: Types.ObjectId | null } | null;
}

const nextSchema = new Schema(
  { action: { type: String, enum: PROMOTION_ACTIONS, required: true }, year: { type: Id, ref: "AcademicYear", default: null }, section: { type: Id, ref: "Section", default: null } },
  { _id: false },
);

const enrolmentSchema = new Schema<IEnrolment>(
  {
    org: { type: Id, ref: "Org", required: true },
    student: { type: Id, ref: "Student", required: true },
    year: { type: Id, ref: "AcademicYear", required: true },
    section: { type: Id, ref: "Section", required: true },
    rollNo: { type: Number, default: null },
    status: { type: String, enum: ENROLMENT_STATUSES, default: "active" },
    electives: [{ type: Id, ref: "Subject" }],
    from: { type: String, required: true },
    to: { type: String, default: null },
    next: { type: nextSchema, default: null },
  },
  { timestamps: true },
);
enrolmentSchema.index({ org: 1, student: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
enrolmentSchema.index({ org: 1, section: 1, rollNo: 1 }, { unique: true, partialFilterExpression: { status: "active", rollNo: { $type: "number" } } });
enrolmentSchema.index({ org: 1, section: 1, status: 1 });
enrolmentSchema.index({ org: 1, student: 1, from: -1 });

export default model<IEnrolment>("Enrolment", enrolmentSchema);
