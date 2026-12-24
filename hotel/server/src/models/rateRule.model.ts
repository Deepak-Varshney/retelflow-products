import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { RULE_KINDS, type RuleKind } from "../config/enums";

export interface IRateRule {
  org: Types.ObjectId;
  name: string;
  /** Empty means every type. */
  roomTypes: Types.ObjectId[];
  from: string;
  /** Included. */
  to: string;
  /** Empty means every day. 0 is Sunday. */
  weekdays: number[];
  kind: RuleKind;
  value: number;
  minNights: number;
  priority: number;
  active: boolean;
  createdAt: Date;
}
export type RateRuleDoc = HydratedDocument<IRateRule>;

const rateRuleSchema = new Schema<IRateRule>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true },
    roomTypes: [{ type: Schema.Types.ObjectId, ref: "RoomType" }],
    from: { type: String, required: true },
    to: { type: String, required: true },
    weekdays: { type: [Number], default: [] },
    kind: { type: String, enum: RULE_KINDS, required: true },
    value: { type: Number, required: true },
    minNights: { type: Number, default: 1 },
    priority: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
rateRuleSchema.index({ org: 1, active: 1, from: 1, to: 1 });

export default model<IRateRule>("RateRule", rateRuleSchema);
