import { Schema, model, type Types } from "mongoose";
import { DOSE_STATUSES, type DoseStatus } from "../config/lists";
import { personSchema, reasonedSchema, uniqueWhenSet, type IReasoned, type Person } from "./clinicalParts";

export interface IDose {
  org: Types.ObjectId;
  order: Types.ObjectId;
  admission: Types.ObjectId;
  patient: Types.ObjectId;
  date: string;
  time?: string;
  /** `order:date:time`, or `order:requestKey` when as needed. Unset when voided. */
  slotKey?: string;
  status: DoseStatus;
  givenAt: Date;
  by: Person;
  note: string;
  voided?: IReasoned;
  requestKey?: string;
  createdAt: Date;
}

const doseSchema = new Schema<IDose>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    order: { type: Schema.Types.ObjectId, ref: "MedicationOrder", required: true },
    admission: { type: Schema.Types.ObjectId, ref: "Admission", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    date: { type: String, required: true },
    time: String,
    slotKey: String,
    status: { type: String, enum: DOSE_STATUSES, required: true },
    givenAt: { type: Date, required: true },
    by: { type: personSchema, required: true },
    note: { type: String, default: "" },
    voided: reasonedSchema,
    requestKey: String,
  },
  { timestamps: true },
);
doseSchema.index({ org: 1, slotKey: 1 }, uniqueWhenSet("slotKey"));
doseSchema.index({ org: 1, admission: 1, date: 1 });

export default model<IDose>("Dose", doseSchema);
