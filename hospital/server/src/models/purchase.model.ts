import { Schema, model, type Types } from "mongoose";
import { TAX_RATES, type TaxRate } from "../config/lists";
import { amount, bySchema, refTo, uniqueWhenSet, type By } from "./parts";

export interface IPurchaseLine {
  _id: Types.ObjectId;
  medicine: Types.ObjectId;
  name: string;
  batchNo: string;
  expiry: string;
  packs: number;
  freePacks: number;
  unitsPerPack: number;
  packCostPaise: number;
  packMrpPaise: number;
  taxRate: TaxRate;
  totalPaise: number;
}

export interface IPurchase {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  purchaseNo: string;
  supplier: Types.ObjectId;
  supplierName: string;
  invoiceNo: string;
  invoiceOn: string;
  lines: IPurchaseLine[];
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  /** False until every line has reached the stock. */
  posted: boolean;
  requestKey?: string;
  by: By;
  createdAt: Date;
}

const purchaseLineSchema = new Schema<IPurchaseLine>({
  medicine: refTo("Medicine", true),
  name: { type: String, required: true },
  batchNo: { type: String, required: true },
  expiry: { type: String, required: true },
  packs: { type: Number, required: true },
  freePacks: { type: Number, default: 0 },
  unitsPerPack: { type: Number, required: true },
  packCostPaise: amount({ required: true }),
  packMrpPaise: amount({ required: true }),
  taxRate: { type: Number, enum: TAX_RATES, default: 0 },
  totalPaise: amount({ required: true }),
});

const purchaseSchema = new Schema<IPurchase>(
  {
    org: refTo("Org", true),
    purchaseNo: { type: String, required: true },
    supplier: refTo("Supplier", true),
    supplierName: { type: String, required: true },
    invoiceNo: { type: String, required: true, uppercase: true, trim: true },
    invoiceOn: { type: String, required: true },
    lines: [purchaseLineSchema],
    taxablePaise: amount({ required: true }),
    taxPaise: amount({ required: true }),
    totalPaise: amount({ required: true }),
    posted: { type: Boolean, default: false },
    requestKey: String,
    by: { type: bySchema, required: true },
  },
  { timestamps: true },
);
purchaseSchema.index({ org: 1, supplier: 1, invoiceNo: 1 }, { unique: true });
purchaseSchema.index({ org: 1, purchaseNo: 1 }, { unique: true });
purchaseSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
purchaseSchema.index({ org: 1, invoiceOn: -1 });

export default model<IPurchase>("Purchase", purchaseSchema);
