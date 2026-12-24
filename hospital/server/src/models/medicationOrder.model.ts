import { Schema, model, type Types } from "mongoose";
import { ROUTES, type Route } from "../config/lists";
import { allergyAckSchema, personSchema, reasonedSchema, uniqueWhenSet, type IAllergyAck, type IReasoned, type Person } from "./clinicalParts";

export interface IMedicationOrder {
  org: Types.ObjectId;
  admission: Types.ObjectId;
  patient: Types.ObjectId;
  medicine: Types.ObjectId | null;
  name: string;
  dose: string;
  route: Route;
  times: string[];
  asNeeded: boolean;
  startOn: string;
  endOn?: string;
  instructions: string;
  orderedBy: Person;
  orderedAt: Date;
  status: "active" | "stopped";
  stopped?: IReasoned;
  allergyAck?: IAllergyAck;
  requestKey?: string;
}

const medicationOrderSchema = new Schema<IMedicationOrder>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    admission: { type: Schema.Types.ObjectId, ref: "Admission", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    medicine: { type: Schema.Types.ObjectId, ref: "Medicine", default: null },
    name: { type: String, required: true },
    dose: { type: String, required: true },
    route: { type: String, enum: ROUTES, required: true },
    times: [String],
    asNeeded: { type: Boolean, default: false },
    startOn: { type: String, required: true },
    endOn: String,
    instructions: { type: String, default: "" },
    orderedBy: { type: personSchema, required: true },
    orderedAt: { type: Date, required: true },
    status: { type: String, enum: ["active", "stopped"], default: "active" },
    stopped: reasonedSchema,
    allergyAck: allergyAckSchema,
    requestKey: String,
  },
  { timestamps: true },
);
medicationOrderSchema.index({ org: 1, admission: 1, status: 1 });
medicationOrderSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));

export default model<IMedicationOrder>("MedicationOrder", medicationOrderSchema);
