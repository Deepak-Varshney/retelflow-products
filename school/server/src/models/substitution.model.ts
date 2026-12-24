import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface ISubstitution {
  org: Types.ObjectId;
  date: string;
  section: Types.ObjectId;
  period: number;
  subject: Types.ObjectId;
  absentTeacher: Types.ObjectId;
  substitute: Types.ObjectId;
}

const substitutionSchema = new Schema<ISubstitution>(
  {
    org: { type: Id, ref: "Org", required: true },
    date: { type: String, required: true },
    section: { type: Id, ref: "Section", required: true },
    period: { type: Number, required: true },
    subject: { type: Id, ref: "Subject", required: true },
    absentTeacher: { type: Id, ref: "Staff", required: true },
    substitute: { type: Id, ref: "Staff", required: true },
  },
  { timestamps: true },
);
substitutionSchema.index({ org: 1, date: 1, section: 1, period: 1 }, { unique: true });
substitutionSchema.index({ org: 1, date: 1, substitute: 1, period: 1 }, { unique: true });

export default model<ISubstitution>("Substitution", substitutionSchema);
