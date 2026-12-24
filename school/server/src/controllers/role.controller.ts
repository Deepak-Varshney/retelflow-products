import type { Request } from "express";
import { ACTIONS, OWNER_KEY, type Action, type Permissions } from "../config/actions";
import { RESOURCES } from "../config/permissions";
import Role from "../models/role.model";
import User from "../models/user.model";
import { fail, handle, objectId, ok, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { covers } from "./user.controller";

/** Keeps known resources and actions only. Any write permission also needs read. */
function cleanPermissions(req: Request, input: unknown): Permissions {
  const source = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const permissions: Permissions = {};
  for (const { key } of RESOURCES) {
    const asked = Array.isArray(source[key]) ? (source[key] as unknown[]) : [];
    const actions = ACTIONS.filter((a) => asked.includes(a)) as Action[];
    if (actions.length) permissions[key] = actions.includes("read") ? actions : ["read", ...actions];
  }
  if (!covers(req.user, permissions)) fail(403, "You cannot give more access than you have");
  return permissions;
}

export const listRoles = handle(async (req, res) => {
  const [roles, counts] = await Promise.all([
    Role.find({ org: req.orgId }).sort({ isSystem: -1, _id: 1 }).lean(),
    User.aggregate<{ _id: unknown; count: number }>([{ $match: { org: req.orgId, status: "active" } }, { $group: { _id: "$role", count: { $sum: 1 } } }]),
  ]);
  const byRole = new Map(counts.map((c) => [String(c._id), c.count]));
  ok(res, { roles: roles.map((r) => ({ ...r, users: byRole.get(String(r._id)) ?? 0 })), resources: RESOURCES });
});

export const createRole = handle(async (req, res) => {
  const name = text(req.body.name, 60);
  if (!name) fail(400, "Enter a role name");
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (!key || (await Role.exists({ org: req.orgId, key }))) fail(409, "A role with this name already exists");
  const role = await Role.create({ org: req.orgId, key, name, description: text(req.body.description, 200), permissions: cleanPermissions(req, req.body.permissions) });
  await logActivity(req, { action: "create", entity: "role", entityId: role._id, summary: `Created the role ${name}` });
  ok(res, role, 201);
});

export const updateRole = handle(async (req, res) => {
  const role = await Role.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!role) return fail(404, "Role not found");
  if (role.key === OWNER_KEY) fail(400, "The owner role always has full access");
  if (role._id.equals(req.user.role)) fail(400, "You cannot change your own role");
  if (!covers(req.user, role.permissions)) fail(403, "You cannot change a role with more access than yours");
  const before = role.permissions;
  if ("name" in req.body) role.name = text(req.body.name, 60) || fail(400, "Enter a role name");
  if ("description" in req.body) role.description = text(req.body.description, 200);
  if ("permissions" in req.body) {
    role.permissions = cleanPermissions(req, req.body.permissions);
    role.markModified("permissions");
  }
  await role.save();
  await logActivity(req, { action: "update", entity: "role", entityId: role._id, summary: `Changed the role ${role.name}`, before, after: role.permissions });
  ok(res, role);
});

export const deleteRole = handle(async (req, res) => {
  const role = await Role.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!role) return fail(404, "Role not found");
  if (role.isSystem) fail(400, "Built-in roles cannot be deleted");
  if (await User.exists({ org: req.orgId, role: role._id })) fail(409, "Move everyone to another role first");
  await role.deleteOne();
  await logActivity(req, { action: "delete", entity: "role", entityId: role._id, summary: `Deleted the role ${role.name}`, before: role.permissions });
  ok(res);
});
