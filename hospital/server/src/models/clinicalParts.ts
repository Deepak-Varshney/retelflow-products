import { Schema, type Types } from "mongoose";
import { ALLERGY_SEVERITIES, MEDICINE_FORMS, ROUTES, type AllergySeverity, type MedicineForm, type Route } from "../config/lists";

/** Pieces shared by the clinical models. */

export type Lean<T> = T & { _id: Types.ObjectId };

export interface Person {
  _id: Types.ObjectId;
  name: string;
}
export const personSchema = new Schema<Person>({ _id: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

export interface IAllergy {
  substance: string;
  reaction: string;
  severity: AllergySeverity;
}
export const allergySchema = new Schema<IAllergy>(
  { substance: { type: String, required: true }, reaction: { type: String, default: "" }, severity: { type: String, enum: ALLERGY_SEVERITIES, default: "unknown" } },
  { _id: false },
);

export interface IAddendum {
  _id: Types.ObjectId;
  text: string;
  by: Person;
  at: Date;
}
export const addendumSchema = new Schema<IAddendum>({ text: { type: String, required: true }, by: { type: personSchema, required: true }, at: { type: Date, required: true } });

export interface IRxItem {
  medicine: Types.ObjectId | null;
  name: string;
  strength: string;
  form: MedicineForm;
  dose: string;
  route: Route;
  frequency: string;
  timing: string;
  durationDays: number | null;
  instructions: string;
}
export const rxItemSchema = new Schema<IRxItem>(
  {
    medicine: { type: Schema.Types.ObjectId, ref: "Medicine", default: null },
    name: { type: String, default: "" },
    strength: { type: String, default: "" },
    form: { type: String, enum: MEDICINE_FORMS, default: "other" },
    dose: { type: String, default: "" },
    route: { type: String, enum: ROUTES, default: "other" },
    frequency: { type: String, default: "" },
    timing: { type: String, default: "" },
    durationDays: { type: Number, default: null },
    instructions: { type: String, default: "" },
  },
  { _id: false },
);

export interface IAllergyAck {
  reason: string;
  at: Date;
}
export const allergyAckSchema = new Schema<IAllergyAck>({ reason: { type: String, required: true }, at: { type: Date, required: true } }, { _id: false });

/** Who took an entry back or stopped it, and why. */
export interface IReasoned {
  reason: string;
  by: Person;
  at: Date;
}
export const reasonedSchema = new Schema<IReasoned>({ reason: { type: String, required: true }, by: { type: personSchema, required: true }, at: { type: Date, required: true } }, { _id: false });

/** Unique only where the field is present. */
export const uniqueWhenSet = (field: string) => ({ unique: true, partialFilterExpression: { [field]: { $exists: true } } });
