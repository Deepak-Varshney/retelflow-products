import { Schema, model, type Types } from "mongoose";
import { SERVICE_GROUPS, TAX_RATES, type ServiceGroup, type TaxRate } from "../config/lists";
import { amount, refTo } from "./parts";

export interface IService {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  name: string;
  code: string;
  group: ServiceGroup;
  pricePaise: number;
  taxRate: TaxRate;
  active: boolean;
}

const serviceSchema = new Schema<IService>(
  {
    org: refTo("Org", true),
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    group: { type: String, enum: SERVICE_GROUPS, required: true },
    pricePaise: amount({ required: true, min: 0 }),
    taxRate: { type: Number, enum: TAX_RATES, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
serviceSchema.index({ org: 1, code: 1 }, { unique: true });

export default model<IService>("Service", serviceSchema);
