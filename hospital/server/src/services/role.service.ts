import type { Types } from "mongoose";
import { DEFAULT_ROLES } from "../config/permissions";
import Role from "../models/role.model";

/** Creates any default role the organisation does not have yet. Edited roles are left alone. */
export async function ensureRoles(org: Types.ObjectId) {
  await Role.bulkWrite(
    DEFAULT_ROLES.map((role) => ({
      updateOne: { filter: { org, key: role.key }, update: { $setOnInsert: { ...role, org, isSystem: true } }, upsert: true },
    })),
  );
  const roles = await Role.find({ org });
  return Object.fromEntries(roles.map((r) => [r.key, r]));
}
