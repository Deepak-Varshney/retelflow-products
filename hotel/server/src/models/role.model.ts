import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import type { Permissions } from "../config/actions";

export interface IRole {
  org: Types.ObjectId;
  key: string;
  name: string;
  description?: string;
  permissions: Permissions;
  isSystem: boolean;
}
export type RoleDoc = HydratedDocument<IRole>;

const roleSchema = new Schema<IRole>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    key: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: String,
    permissions: { type: Schema.Types.Mixed, default: {} },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true, minimize: false },
);
roleSchema.index({ org: 1, key: 1 }, { unique: true });

export default model<IRole>("Role", roleSchema);
