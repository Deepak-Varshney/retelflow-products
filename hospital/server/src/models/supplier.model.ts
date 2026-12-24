import { Schema, model, type Types } from "mongoose";
import { refTo } from "./parts";

export interface ISupplier {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  name: string;
  phone: string;
  gstin: string;
  drugLicenceNo: string;
  address: string;
  active: boolean;
}

const supplierSchema = new Schema<ISupplier>(
  {
    org: refTo("Org", true),
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: "" },
    gstin: { type: String, default: "" },
    drugLicenceNo: { type: String, default: "" },
    address: { type: String, default: "" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
supplierSchema.index({ org: 1, name: 1 }, { unique: true });

export default model<ISupplier>("Supplier", supplierSchema);
