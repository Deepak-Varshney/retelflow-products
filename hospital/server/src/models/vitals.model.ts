import { Schema, model, type Types } from "mongoose";
import { personSchema, reasonedSchema, uniqueWhenSet, type IReasoned, type Person } from "./clinicalParts";

export const VITAL_FIELDS = ["tempF", "pulse", "respRate", "bpSys", "bpDia", "spo2", "sugarMgDl", "weightKg", "heightCm", "painScore"] as const;
export type VitalField = (typeof VITAL_FIELDS)[number];

export interface IVitals extends Partial<Record<VitalField, number>> {
  org: Types.ObjectId;
  patient: Types.ObjectId;
  appointment?: Types.ObjectId;
  admission?: Types.ObjectId;
  at: Date;
  by: Person;
  note: string;
  voided?: IReasoned;
  requestKey?: string;
  createdAt: Date;
}

const vitalsSchema = new Schema<IVitals>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment" },
    admission: { type: Schema.Types.ObjectId, ref: "Admission" },
    at: { type: Date, required: true },
    by: { type: personSchema, required: true },
    tempF: Number,
    pulse: Number,
    respRate: Number,
    bpSys: Number,
    bpDia: Number,
    spo2: Number,
    sugarMgDl: Number,
    weightKg: Number,
    heightCm: Number,
    painScore: Number,
    note: { type: String, default: "" },
    voided: reasonedSchema,
    requestKey: String,
  },
  { timestamps: true },
);
vitalsSchema.index({ org: 1, patient: 1, at: -1 });
vitalsSchema.index({ org: 1, admission: 1, at: -1 });
vitalsSchema.index({ org: 1, appointment: 1, at: -1 });
vitalsSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));

export default model<IVitals>("Vitals", vitalsSchema);
