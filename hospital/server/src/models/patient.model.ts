import { Schema, model, type Types } from "mongoose";
import { ALLERGY_STATUSES, BLOOD_GROUPS, SEXES, type AllergyStatus, type BloodGroup, type Sex } from "../config/lists";
import { allergySchema, uniqueWhenSet, type IAllergy } from "./clinicalParts";

export interface IPatient {
  org: Types.ObjectId;
  uhid: string;
  name: string;
  /** Lowercase letters and single spaces, for search and duplicate checks. */
  nameKey: string;
  sex: Sex;
  dob?: string;
  ageYears?: number;
  /** The day `ageYears` was told. */
  ageOn?: string;
  phone: string;
  altPhone: string;
  guardianName: string;
  address: string;
  city: string;
  pincode: string;
  bloodGroup?: BloodGroup;
  allergyStatus: AllergyStatus;
  allergies: IAllergy[];
  conditions: string[];
  messageConsent: boolean;
  noticeGivenAt?: Date;
  requestKey?: string;
  createdAt: Date;
}

const patientSchema = new Schema<IPatient>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    uhid: { type: String, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    sex: { type: String, enum: SEXES, required: true },
    dob: String,
    ageYears: Number,
    ageOn: String,
    phone: { type: String, required: true },
    altPhone: { type: String, default: "" },
    guardianName: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    pincode: { type: String, default: "" },
    bloodGroup: { type: String, enum: BLOOD_GROUPS },
    allergyStatus: { type: String, enum: ALLERGY_STATUSES, default: "not_asked" },
    allergies: [allergySchema],
    conditions: [String],
    messageConsent: { type: Boolean, default: false },
    noticeGivenAt: Date,
    requestKey: String,
  },
  { timestamps: true },
);
patientSchema.index({ org: 1, uhid: 1 }, { unique: true });
patientSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
patientSchema.index({ org: 1, phone: 1 });
patientSchema.index({ org: 1, nameKey: 1 });
patientSchema.index({ org: 1, createdAt: -1 });

export default model<IPatient>("Patient", patientSchema);
