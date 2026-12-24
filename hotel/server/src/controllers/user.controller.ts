import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { can, type AuthUser } from "../middleware/auth";
import { OWNER_KEY, type Permissions } from "../config/actions";
import Role, { type RoleDoc } from "../models/role.model";
import User, { type IUser } from "../models/user.model";
import { endUserSessions } from "../services/session.service";
import { fail, handle, list, objectId, ok, oneOf, page, phoneNumber, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";

/** True when the person already holds every permission in the set. */
export const covers = (user: AuthUser, permissions: Permissions) =>
  Object.entries(permissions).every(([resource, actions]) => actions.every((action) => can(user, resource, action)));

/** Nobody can hand out, or take over, a role with more access than their own. */
async function assignableRole(req: Request, id: unknown): Promise<RoleDoc> {
  const role = await Role.findOne({ _id: objectId(id, "Role"), org: req.orgId });
  if (!role) return fail(400, "Choose a role");
  const owner = req.user.isSuperadmin || req.user.roleKey === OWNER_KEY;
  if (!owner && (role.key === OWNER_KEY || !covers(req.user, role.permissions))) fail(403, "You cannot manage a login with more access than yours");
  return role;
}

function emailAddress(value: unknown) {
  const email = text(value, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address");
  return email;
}

function newPassword(value: unknown) {
  if (typeof value !== "string" || value.length < 8 || value.length > 72) fail(400, "Use a password of 8 to 72 characters");
  return value;
}

async function ensureFree(email: string, phone: string, except?: Types.ObjectId) {
  const taken: FilterQuery<IUser>[] = [];
  if (email) taken.push({ email });
  if (phone) taken.push({ phone });
  if (taken.length && (await User.exists({ $or: taken, _id: { $ne: except } }))) fail(409, "This email or phone already has a login");
}

export const listUsers = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IUser> = { org: req.orgId };
  if (req.query.role) filter.role = objectId(req.query.role, "Role");
  if (req.query.status) filter.status = oneOf(req.query.status, ["active", "inactive"] as const, "Status");
  if (req.query.search) filter.$or = [{ name: rx(req.query.search) }, { email: rx(req.query.search) }, { phone: rx(req.query.search) }];
  const [items, total] = await Promise.all([
    User.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit).populate("role", "key name").lean(),
    User.countDocuments(filter),
  ]);
  list(res, items, total, req);
});

export const createUser = handle(async (req, res) => {
  const name = text(req.body.name, 100);
  const email = emailAddress(req.body.email);
  const phone = phoneNumber(req.body.phone);
  if (!name) fail(400, "Enter a name");
  if (!email && !phone) fail(400, "Enter an email or a phone number");
  const [role] = await Promise.all([assignableRole(req, req.body.role), ensureFree(email, phone)]);
  const user = await User.create({
    org: req.orgId,
    name,
    email: email || undefined,
    phone: phone || undefined,
    password: newPassword(req.body.password),
    role: role._id,
    title: text(req.body.title, 80) || undefined,
    mustChangePassword: true,
  });
  await logActivity(req, { action: "create", entity: "user", entityId: user._id, summary: `Added ${name} as ${role.name}` });
  ok(res, { _id: user._id }, 201);
});

export const updateUser = handle(async (req, res) => {
  const user = await User.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!user) return fail(404, "Login not found");
  await assignableRole(req, user.role);
  const self = user._id.equals(req.user._id);
  const { body } = req;

  if ("name" in body) user.name = text(body.name, 100) || fail(400, "Enter a name");
  if ("title" in body) user.title = text(body.title, 80);
  if ("email" in body || "phone" in body) {
    const email = "email" in body ? emailAddress(body.email) : (user.email ?? "");
    const phone = "phone" in body ? phoneNumber(body.phone) : (user.phone ?? "");
    if (!email && !phone) fail(400, "Enter an email or a phone number");
    await ensureFree(email, phone, user._id);
    user.email = email || undefined;
    user.phone = phone || undefined;
  }
  if (body.role && String(body.role) !== String(user.role)) {
    if (self) fail(400, "You cannot change your own role");
    user.role = (await assignableRole(req, body.role))._id;
  }
  if (body.status) {
    if (self) fail(400, "You cannot change your own status");
    user.status = oneOf(body.status, ["active", "inactive"] as const, "Status");
  }
  if (body.password) {
    if (self) fail(400, "Change your own password from your account page");
    user.password = newPassword(body.password);
    user.mustChangePassword = true;
  }
  const passwordChanged = user.isModified("password");
  await user.save();
  if (passwordChanged || user.status === "inactive") await endUserSessions(user._id);
  await logActivity(req, { action: "update", entity: "user", entityId: user._id, summary: passwordChanged ? `Reset the password of ${user.name}` : `Updated ${user.name}` });
  ok(res, { _id: user._id });
});
