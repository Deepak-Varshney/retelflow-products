import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { GUEST_TAGS, ID_TYPES, type GuestTag, type IdType } from "../config/enums";

export interface IGuestIdentity {
  type: IdType;
  last4: string;
  /** AES-256-GCM of the full number. Never selected by default, and empty for Aadhaar. */
  enc?: string;
  expiry?: string | null;
  country: string;
  verifiedAt?: Date | null;
  verifiedBy?: Types.ObjectId | null;
}

export interface IGuest {
  org: Types.ObjectId;
  name: string;
  phone: string;
  email: string;
  nationality: string;
  gender: "male" | "female" | "other" | "";
  address: string;
  city: string;
  stateName: string;
  company: string;
  gstin: string;
  tags: GuestTag[];
  preferences: string;
  notes: string;
  identity?: IGuestIdentity | null;
  createdAt: Date;
  updatedAt: Date;
}
export type GuestDoc = HydratedDocument<IGuest>;

const line = { type: String, default: "", trim: true };

const identitySchema = new Schema<IGuestIdentity>(
  {
    type: { type: String, enum: ID_TYPES, required: true },
    last4: { type: String, required: true },
    enc: { type: String, select: false },
    expiry: { type: String, default: null },
    country: line,
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: false },
);

const guestSchema = new Schema<IGuest>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    phone: line,
    email: line,
    nationality: { type: String, default: "Indian", trim: true },
    gender: { type: String, enum: ["male", "female", "other", ""], default: "" },
    address: line,
    city: line,
    stateName: line,
    company: line,
    gstin: line,
    tags: { type: [{ type: String, enum: GUEST_TAGS }], default: [] },
    preferences: line,
    notes: line,
    identity: { type: identitySchema, default: null },
  },
  { timestamps: true },
);
guestSchema.index({ org: 1, phone: 1 });
guestSchema.index({ org: 1, name: 1 });

export default model<IGuest>("Guest", guestSchema);
