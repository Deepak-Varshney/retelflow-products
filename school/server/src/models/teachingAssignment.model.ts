import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface ITeachingAssignment {
  org: Types.ObjectId;
  section: Types.ObjectId;
  subject: Types.ObjectId;
  teacher: Types.ObjectId;
}

const teachingAssignmentSchema = new Schema<ITeachingAssignment>(
  {
    org: { type: Id, ref: "Org", required: true },
    section: { type: Id, ref: "Section", required: true },
    subject: { type: Id, ref: "Subject", required: true },
    teacher: { type: Id, ref: "Staff", required: true },
  },
  { timestamps: true },
);
teachingAssignmentSchema.index({ org: 1, section: 1, subject: 1 }, { unique: true });
teachingAssignmentSchema.index({ org: 1, teacher: 1 });

export default model<ITeachingAssignment>("TeachingAssignment", teachingAssignmentSchema);
