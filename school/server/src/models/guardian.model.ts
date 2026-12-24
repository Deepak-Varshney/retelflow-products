import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface IGuardian {
  org: Types.ObjectId;
  name: string;
  /** Bare 10 digits. */
  phone: string;
  email: string;
  occupation: string;
  user: Types.ObjectId | null;
}

const guardianSchema = new Schema<IGuardian>(
  {
    org: { type: Id, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, match: [/^\d{10}$/, "Enter a 10 digit phone number"] },
    email: { type: String, default: "", trim: true },
    occupation: { type: String, default: "", trim: true },
    user: { type: Id, ref: "User", default: null },
  },
  { timestamps: true },
);
guardianSchema.index({ org: 1, phone: 1 }, { unique: true });

export default model<IGuardian>("Guardian", guardianSchema);
