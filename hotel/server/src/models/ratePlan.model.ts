import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { CANCEL_FEES, MEAL_PLANS, type CancelFee, type MealPlan } from "../config/enums";

export interface IRatePlan {
  org: Types.ObjectId;
  code: string;
  name: string;
  mealPlan: MealPlan;
  mealAdultPaise: number;
  mealChildPaise: number;
  freeCancelHours: number;
  cancelFee: CancelFee;
  cancelFeeBps: number;
  noShowFee: CancelFee;
  noShowFeeBps: number;
  isDefault: boolean;
  active: boolean;
}
export type RatePlanDoc = HydratedDocument<IRatePlan>;

const ratePlanSchema = new Schema<IRatePlan>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    mealPlan: { type: String, enum: MEAL_PLANS, default: "EP" },
    mealAdultPaise: { type: Number, default: 0 },
    mealChildPaise: { type: Number, default: 0 },
    freeCancelHours: { type: Number, default: 0 },
    cancelFee: { type: String, enum: CANCEL_FEES, default: "none" },
    cancelFeeBps: { type: Number, default: 0 },
    noShowFee: { type: String, enum: CANCEL_FEES, default: "none" },
    noShowFeeBps: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
ratePlanSchema.index({ org: 1, code: 1 }, { unique: true });

export default model<IRatePlan>("RatePlan", ratePlanSchema);
