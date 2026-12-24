import { Schema, model, type Types } from "mongoose";
import { STOCK_MOVE_KINDS, type StockMoveKind } from "../config/lists";
import { bySchema, refTo, uniqueWhenSet, type By } from "./parts";

export interface IStockMove {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  medicine: Types.ObjectId;
  batch: Types.ObjectId;
  batchNo: string;
  kind: StockMoveKind;
  /** Signed units. */
  units: number;
  reference: string;
  reason: string;
  by: By;
  /** The stock change this row records. Also stops a repeated request adding a second row. */
  requestKey?: string;
  createdAt: Date;
}

const stockMoveSchema = new Schema<IStockMove>(
  {
    org: refTo("Org", true),
    medicine: refTo("Medicine", true),
    batch: refTo("Batch", true),
    batchNo: { type: String, required: true },
    kind: { type: String, enum: STOCK_MOVE_KINDS, required: true },
    units: { type: Number, required: true },
    reference: { type: String, default: "" },
    reason: { type: String, default: "" },
    by: { type: bySchema, required: true },
    requestKey: String,
  },
  { timestamps: true },
);
stockMoveSchema.index({ org: 1, medicine: 1, createdAt: -1 });
stockMoveSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));

export default model<IStockMove>("StockMove", stockMoveSchema);
