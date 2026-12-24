import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { TAX_CODES, type TaxCode } from "../config/enums";

export interface ITaxSlab {
  uptoPaise: number | null;
  rateBps: number;
}
export interface ITaxRule {
  org: Types.ObjectId;
  code: TaxCode;
  name: string;
  sac: string;
  from: string;
  /** Ascending by uptoPaise; the last one has no limit. */
  slabs: ITaxSlab[];
}
export type TaxRuleDoc = HydratedDocument<ITaxRule>;

const taxRuleSchema = new Schema<ITaxRule>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    code: { type: String, enum: TAX_CODES, required: true },
    name: { type: String, required: true },
    sac: { type: String, default: "" },
    from: { type: String, required: true },
    slabs: [new Schema<ITaxSlab>({ uptoPaise: { type: Number, default: null }, rateBps: { type: Number, required: true } }, { _id: false })],
  },
  { timestamps: true },
);
taxRuleSchema.index({ org: 1, code: 1, from: 1 }, { unique: true });

export default model<ITaxRule>("TaxRule", taxRuleSchema);
