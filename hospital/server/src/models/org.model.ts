import { Schema, model, type HydratedDocument } from "mongoose";

export interface IOrg {
  name: string;
  slug: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  logoUrl?: string;
  /** Product-specific settings, validated by the product's own settings code. */
  settings: Record<string, unknown>;
  status: "active" | "suspended";
  createdAt: Date;
}
export type OrgDoc = HydratedDocument<IOrg>;

const orgSchema = new Schema<IOrg>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: String,
    email: String,
    address: String,
    city: String,
    state: String,
    pincode: String,
    gstin: String,
    logoUrl: String,
    settings: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
  },
  { timestamps: true, minimize: false },
);

export default model<IOrg>("Org", orgSchema);
