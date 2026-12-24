import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { DIETS, ORDER_STATUSES, ORDER_TYPES, type Diet, type OrderStatus, type OrderType } from "../config/enums";

export interface IOrder {
  org: Types.ObjectId;
  number: string;
  clientKey: string;
  type: OrderType;
  stay: Types.ObjectId;
  room: Types.ObjectId;
  items: { menuItem: Types.ObjectId; name: string; qty: number; pricePaise: number; diet: Diet; note: string }[];
  note: string;
  status: OrderStatus;
  source: "guest" | "staff";
  subtotalPaise: number;
  charge?: Types.ObjectId | null;
  cancelReason: string;
  readyAt?: Date | null;
  deliveredAt?: Date | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
export type OrderDoc = HydratedDocument<IOrder>;

const orderSchema = new Schema<IOrder>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    clientKey: { type: String, required: true },
    type: { type: String, enum: ORDER_TYPES, required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    items: [
      new Schema(
        {
          menuItem: { type: Schema.Types.ObjectId, ref: "MenuItem", required: true },
          name: { type: String, required: true },
          qty: { type: Number, required: true, min: 1 },
          pricePaise: { type: Number, required: true, min: 0 },
          diet: { type: String, enum: DIETS, required: true },
          note: { type: String, default: "" },
        },
        { _id: false },
      ),
    ],
    note: { type: String, default: "" },
    status: { type: String, enum: ORDER_STATUSES, default: "placed" },
    source: { type: String, enum: ["guest", "staff"], required: true },
    subtotalPaise: { type: Number, required: true, min: 0 },
    charge: { type: Schema.Types.ObjectId, ref: "Charge", default: null },
    cancelReason: { type: String, default: "" },
    readyAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
orderSchema.index({ org: 1, clientKey: 1 }, { unique: true });
orderSchema.index({ org: 1, status: 1, createdAt: 1 });
orderSchema.index({ org: 1, stay: 1 });

export default model<IOrder>("Order", orderSchema);
