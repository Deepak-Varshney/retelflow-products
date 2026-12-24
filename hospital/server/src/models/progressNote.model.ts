import { Schema, model, type Types } from "mongoose";
import { addendumSchema, personSchema, uniqueWhenSet, type IAddendum, type Person } from "./clinicalParts";

export interface IProgressNote {
  org: Types.ObjectId;
  admission: Types.ObjectId;
  patient: Types.ObjectId;
  kind: "doctor" | "nurse";
  text: string;
  by: Person;
  addenda: IAddendum[];
  requestKey?: string;
  createdAt: Date;
}

const progressNoteSchema = new Schema<IProgressNote>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    admission: { type: Schema.Types.ObjectId, ref: "Admission", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    kind: { type: String, enum: ["doctor", "nurse"], required: true },
    text: { type: String, required: true },
    by: { type: personSchema, required: true },
    addenda: [addendumSchema],
    requestKey: String,
  },
  { timestamps: true },
);
progressNoteSchema.index({ org: 1, admission: 1, createdAt: -1 });
progressNoteSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));

export default model<IProgressNote>("ProgressNote", progressNoteSchema);
