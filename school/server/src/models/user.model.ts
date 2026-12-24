import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import bcrypt from "bcryptjs";

export interface IUser {
  org: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
  password: string;
  role: Types.ObjectId;
  /** The student, teacher, guest, doctor or patient record this login belongs to. */
  linkedTo?: Types.ObjectId | null;
  title?: string;
  photoUrl?: string;
  status: "active" | "inactive";
  mustChangePassword: boolean;
  isSuperadmin: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
}
export type UserDoc = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: Schema.Types.ObjectId, ref: "Role", required: true },
    linkedTo: { type: Schema.Types.ObjectId, default: null, index: true },
    title: String,
    photoUrl: String,
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    mustChangePassword: { type: Boolean, default: false },
    isSuperadmin: { type: Boolean, default: false },
    lastLoginAt: Date,
  },
  { timestamps: true },
);
// People sign in with either one, so each is unique across the whole database.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: "string" } } });

userSchema.pre("save", async function (next) {
  if (this.isModified("password")) this.password = await bcrypt.hash(this.password, 12);
  next();
});

export default model<IUser>("User", userSchema);
