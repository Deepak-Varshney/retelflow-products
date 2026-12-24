import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { DIETS, type Diet } from "../config/enums";

export interface IMenuItem {
  org: Types.ObjectId;
  name: string;
  category: string;
  description: string;
  pricePaise: number;
  diet: Diet;
  available: boolean;
  sort: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export type MenuItemDoc = HydratedDocument<IMenuItem>;

const menuItemSchema = new Schema<IMenuItem>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    pricePaise: { type: Number, required: true, min: 0 },
    diet: { type: String, enum: DIETS, default: "veg" },
    available: { type: Boolean, default: true },
    sort: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
menuItemSchema.index({ org: 1, category: 1, sort: 1 });

export default model<IMenuItem>("MenuItem", menuItemSchema);
