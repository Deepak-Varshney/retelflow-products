import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { CHARGE_KINDS, TAX_CODES, type ChargeKind, type TaxCode } from "../config/enums";

export interface ICharge {
  org: Types.ObjectId;
  folio: Types.ObjectId;
  stay?: Types.ObjectId | null;
  roomNumber: string;
  businessDate: string;
  kind: ChargeKind;
  taxCode: TaxCode;
  description: string;
  parts: { label: string; amountPaise: number }[];
  qty: number;
  unitPaise: number;
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  sac: string;
  rateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  /** Meal share before and after discount. */
  mealGrossPaise: number;
  mealPaise: number;
  /** Set on both halves of a split charge: a later discount must not pick a new slab. */
  rateLocked: boolean;
  splitOf?: Types.ObjectId | null;
  uniqueKey?: string;
  status: "posted" | "void";
  voidReason: string;
  voidedBy?: Types.ObjectId | null;
  voidedAt?: Date | null;
  invoice?: Types.ObjectId | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
export type ChargeDoc = HydratedDocument<ICharge>;

const amount = { type: Number, required: true, default: 0, validate: { validator: Number.isInteger, message: "Amount is not valid" } };

const chargeSchema = new Schema<ICharge>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    folio: { type: Schema.Types.ObjectId, ref: "Folio", required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", default: null },
    roomNumber: { type: String, default: "" },
    businessDate: { type: String, required: true },
    kind: { type: String, enum: CHARGE_KINDS, required: true },
    taxCode: { type: String, enum: TAX_CODES, required: true },
    description: { type: String, required: true },
    parts: { type: [new Schema({ label: String, amountPaise: Number }, { _id: false })], default: [] },
    qty: { type: Number, default: 1 },
    unitPaise: amount,
    grossPaise: amount,
    discountPaise: amount,
    taxablePaise: amount,
    sac: { type: String, default: "" },
    rateBps: { type: Number, default: 0 },
    cgstPaise: amount,
    sgstPaise: amount,
    totalPaise: amount,
    mealGrossPaise: amount,
    mealPaise: amount,
    rateLocked: { type: Boolean, default: false },
    splitOf: { type: Schema.Types.ObjectId, ref: "Charge", default: null },
    uniqueKey: String,
    status: { type: String, enum: ["posted", "void"], default: "posted" },
    voidReason: { type: String, default: "" },
    voidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    voidedAt: { type: Date, default: null },
    invoice: { type: Schema.Types.ObjectId, ref: "Invoice", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
chargeSchema.index({ org: 1, uniqueKey: 1 }, { unique: true, partialFilterExpression: { uniqueKey: { $type: "string" } } });
chargeSchema.index({ org: 1, folio: 1 });
chargeSchema.index({ org: 1, stay: 1, businessDate: 1 });
chargeSchema.index({ org: 1, businessDate: 1, kind: 1 });

export default model<ICharge>("Charge", chargeSchema);
