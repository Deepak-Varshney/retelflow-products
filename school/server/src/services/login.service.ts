import crypto from "crypto";
import type { Request } from "express";
import type { Types } from "mongoose";
import { OWNER_KEY } from "../config/actions";
import { covers } from "../controllers/user.controller";
import Role, { type RoleDoc } from "../models/role.model";
import User from "../models/user.model";
import { fail } from "../utils/http";
import { logActivity } from "../utils/log";
import { isDuplicate } from "./institution.service";
import { endUserSessions } from "./session.service";

type Id = Types.ObjectId;

// Letters and digits that cannot be mistaken for each other when read out.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const temporaryPassword = () => Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");

export async function roleByKey(org: Id, key: string): Promise<RoleDoc> {
  return (await Role.findOne({ org, key })) ?? fail(400, "Choose a role");
}

/** Nobody may hand out, reset or disable a login with more access than their own. */
export function assertCovers(req: Request, role: Pick<RoleDoc, "key" | "permissions">) {
  if (req.user.isSuperadmin || req.user.roleKey === OWNER_KEY) return;
  if (role.key === OWNER_KEY || !covers(req.user, role.permissions)) fail(403, "You cannot manage a login with more access than yours");
}

type Person = {
  _id: Id;
  name: string;
  entity: "student" | "guardian" | "staff";
  role: RoleDoc;
  email?: string;
  /** With country code. */
  phone?: string;
  /** Points the record at its login. */
  link: (user: Id) => Promise<unknown>;
  linked: boolean;
};

/** Makes the login of a student, guardian or staff member, or resets its password. */
export async function createLogin(req: Request, person: Person, reset: boolean): Promise<{ login: string; temporaryPassword: string }> {
  const org = req.orgId;
  const password = temporaryPassword();
  const existing = await User.findOne({ org, linkedTo: person._id }).select("+password");
  if (existing) {
    if (!reset && person.linked) fail(409, `${person.name} already has a login.`);
    const role = await Role.findOne({ _id: existing.role, org });
    // The office may manage family logins, but not one that was later given a wider role.
    if (!role || role.key !== person.role.key || person.entity === "staff") assertCovers(req, role ?? person.role);
    existing.password = password;
    existing.mustChangePassword = true;
    await existing.save();
    await Promise.all([person.link(existing._id), endUserSessions(existing._id)]);
    await logActivity(req, { action: "update", entity: person.entity, entityId: person._id, summary: `Reset the login password of ${person.name}` });
    return { login: existing.email || existing.phone || "", temporaryPassword: password };
  }

  try {
    const user = await User.create({ org, name: person.name, email: person.email || undefined, phone: person.phone || undefined, password, role: person.role._id, linkedTo: person._id, mustChangePassword: true });
    await person.link(user._id);
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    fail(409, err.keyPattern?.phone ? "This phone number already has a login." : "This email already has a login.");
  }
  await logActivity(req, { action: "create", entity: person.entity, entityId: person._id, summary: `Created a ${person.role.name.toLowerCase()} login for ${person.name}` });
  return { login: person.phone || person.email || "", temporaryPassword: password };
}

/** Signs a person out and blocks their login. */
export async function disableLogin(org: Id, linkedTo: Id) {
  const users = await User.find({ org, linkedTo }, "_id").lean();
  await User.updateMany({ org, linkedTo }, { status: "inactive" });
  await Promise.all(users.map((u) => endUserSessions(u._id)));
}
