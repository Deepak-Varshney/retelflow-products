import { Schema, model, type Types } from "mongoose";
import { DRUG_SCHEDULES, MEDICINE_FORMS, TAX_RATES, type DrugSchedule, type MedicineForm, type TaxRate } from "../config/lists";
import { refTo } from "./parts";

export interface IMedicine {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  name: string;
  generic: string;
  strength: string;
  form: MedicineForm;
  manufacturer: string;
  hsn: string;
  schedule: DrugSchedule;
  taxRate: TaxRate;
  unit: string;
  unitsPerPack: number;
  reorderUnits: number;
  rack: string;
  allergyGroups: string[];
  active: boolean;
}

const medicineSchema = new Schema<IMedicine>(
  {
    org: refTo("Org", true),
    name: { type: String, required: true, trim: true },
    generic: { type: String, default: "", trim: true },
    strength: { type: String, default: "", trim: true },
    form: { type: String, enum: MEDICINE_FORMS, required: true },
    manufacturer: { type: String, default: "", trim: true },
    hsn: { type: String, default: "" },
    schedule: { type: String, enum: DRUG_SCHEDULES, default: "none" },
    taxRate: { type: Number, enum: TAX_RATES, default: 0 },
    unit: { type: String, default: "unit" },
    unitsPerPack: { type: Number, required: true, min: 1 },
    reorderUnits: { type: Number, default: 0, min: 0 },
    rack: { type: String, default: "" },
    allergyGroups: [String],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
medicineSchema.index({ org: 1, name: 1, strength: 1, form: 1, manufacturer: 1 }, { unique: true });
medicineSchema.index({ org: 1, generic: 1 });

export default model<IMedicine>("Medicine", medicineSchema);
