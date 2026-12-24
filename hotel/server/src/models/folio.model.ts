import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { FOLIO_TYPES, type FolioType } from "../config/enums";

export type BillTo = { name: string; company: string; gstin: string; address: string; stateName: string; stateCode: string };

export interface IFolio {
  org: Types.ObjectId;
  reservation: Types.ObjectId;
  stay?: Types.ObjectId | null;
  type: FolioType;
  label: string;
  billTo: BillTo;
  status: "open" | "closed";
  /** The rounding rule in force when the bill was closed, so a later settings change cannot shift it. */
  roundToRupee?: boolean | null;
  busyUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type FolioDoc = HydratedDocument<IFolio>;

const line = { type: String, default: "", trim: true };
export const billToSchema = new Schema<BillTo>({ name: line, company: line, gstin: line, address: line, stateName: line, stateCode: line }, { _id: false });

const folioSchema = new Schema<IFolio>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    reservation: { type: Schema.Types.ObjectId, ref: "Reservation", required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", default: null },
    type: { type: String, enum: FOLIO_TYPES, required: true },
    label: { type: String, required: true, trim: true },
    billTo: { type: billToSchema, default: () => ({}) },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    roundToRupee: { type: Boolean, default: null },
    busyUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
folioSchema.index({ org: 1, stay: 1 });
folioSchema.index({ org: 1, reservation: 1 });
folioSchema.index({ org: 1, status: 1 });

export default model<IFolio>("Folio", folioSchema);
