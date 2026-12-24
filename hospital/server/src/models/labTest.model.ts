import { Schema, model, type Types } from "mongoose";
import { RESULT_KINDS, SEXES, type ResultKind, type Sex } from "../config/lists";
import { amount, refTo } from "./parts";

export interface ILabRange {
  sex: Sex | "any";
  ageFromDays: number;
  ageToDays: number;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  text: string;
}

export interface ILabParameter {
  key: string;
  name: string;
  unit: string;
  kind: ResultKind;
  choices: string[];
  decimals: number;
  ranges: ILabRange[];
}

export interface ILabTest {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  name: string;
  code: string;
  department: string;
  sampleType: string;
  pricePaise: number;
  parameters: ILabParameter[];
  active: boolean;
}

const limit = { type: Number, default: null };

const rangeSchema = new Schema<ILabRange>(
  {
    sex: { type: String, enum: ["any", ...SEXES], default: "any" },
    ageFromDays: { type: Number, default: 0 },
    ageToDays: { type: Number, default: 55_000 },
    low: limit,
    high: limit,
    criticalLow: limit,
    criticalHigh: limit,
    text: { type: String, default: "" },
  },
  { _id: false },
);

const parameterSchema = new Schema<ILabParameter>(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    unit: { type: String, default: "" },
    kind: { type: String, enum: RESULT_KINDS, required: true },
    choices: [String],
    decimals: { type: Number, default: 0 },
    ranges: [rangeSchema],
  },
  { _id: false },
);

const labTestSchema = new Schema<ILabTest>(
  {
    org: refTo("Org", true),
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    department: { type: String, default: "" },
    sampleType: { type: String, default: "" },
    pricePaise: amount({ required: true, min: 0 }),
    parameters: [parameterSchema],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
labTestSchema.index({ org: 1, code: 1 }, { unique: true });

export default model<ILabTest>("LabTest", labTestSchema);
