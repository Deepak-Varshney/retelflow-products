import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface IHomework {
  org: Types.ObjectId;
  section: Types.ObjectId;
  subject: Types.ObjectId;
  teacher: Types.ObjectId;
  title: string;
  details: string;
  link: string;
  assignedOn: string;
  dueOn: string;
  clientKey: string;
}

const homeworkSchema = new Schema<IHomework>(
  {
    org: { type: Id, ref: "Org", required: true },
    section: { type: Id, ref: "Section", required: true },
    subject: { type: Id, ref: "Subject", required: true },
    teacher: { type: Id, ref: "Staff", required: true },
    title: { type: String, required: true, trim: true },
    details: { type: String, default: "", trim: true },
    link: { type: String, default: "", trim: true },
    assignedOn: { type: String, required: true },
    dueOn: { type: String, required: true },
    clientKey: { type: String, required: true },
  },
  { timestamps: true },
);
homeworkSchema.index({ org: 1, clientKey: 1 }, { unique: true });
homeworkSchema.index({ org: 1, section: 1, dueOn: 1 });
homeworkSchema.index({ org: 1, teacher: 1, dueOn: 1 });

export default model<IHomework>("Homework", homeworkSchema);
