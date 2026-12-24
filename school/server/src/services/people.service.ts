import type { Types } from "mongoose";
import { OWNER_KEY, type Action } from "../config/actions";
import Guardian from "../models/guardian.model";
import Role from "../models/role.model";
import Student from "../models/student.model";
import User from "../models/user.model";
import { fail, phoneNumber, text } from "../utils/http";

type Id = Types.ObjectId;

/** An Indian mobile as 10 bare digits, the way people records store it. */
export function mobile(value: unknown, label = "Phone number"): string {
  const phone = phoneNumber(value);
  if (!phone) fail(400, `${label} is required`);
  if (!phone.startsWith("+91") || phone.length !== 13) fail(400, "Enter a 10 digit Indian mobile number");
  return phone.slice(-10);
}

export function emailAddress(value: unknown): string {
  const email = text(value, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address");
  return email;
}

export function webLink(value: unknown): string {
  const link = text(value, 500);
  if (link && !/^https?:\/\/\S+$/i.test(link)) fail(400, "The link must start with https:// or http://");
  return link;
}

/** Login ids of the students and of their guardians. People without a login are left out. */
export async function familyUsers(org: Id, studentIds: Id[]): Promise<{ guardians: Id[]; students: Id[] }> {
  if (!studentIds.length) return { guardians: [], students: [] };
  const students = await Student.find({ org, _id: { $in: studentIds } }, "user guardians.guardian").lean();
  const guardians = await Guardian.find({ org, _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.guardian)) }, user: { $ne: null } }, "user").lean();
  return { guardians: guardians.flatMap((g) => g.user ?? []), students: students.flatMap((s) => s.user ?? []) };
}

export async function primaryContacts(org: Id, studentIds: Id[]): Promise<Map<string, { name: string; phone: string; user: Id | null }>> {
  const students = await Student.find({ org, _id: { $in: studentIds } }, "guardians").lean();
  const main = new Map(students.map((s) => [String(s._id), s.guardians.find((g) => g.isPrimary)?.guardian]));
  const guardians = await Guardian.find({ org, _id: { $in: [...main.values()].filter(Boolean) } }, "name phone user").lean();
  const byId = new Map(guardians.map((g) => [String(g._id), { name: g.name, phone: g.phone, user: g.user }]));
  const contacts = new Map<string, { name: string; phone: string; user: Id | null }>();
  for (const [student, guardian] of main) {
    const contact = byId.get(String(guardian));
    if (contact) contacts.set(student, contact);
  }
  return contacts;
}

/** Active logins whose role holds a permission. */
export const usersWith = (org: Id, resource: string, action: Action) => usersWithAll(org, [`permissions.${resource}`], action);

/** Logins that approve requests: they hold staff_attendance:update and update on the thing itself. */
export const approvers = (org: Id, resource: "leaves" | "attendance") => usersWithAll(org, ["permissions.staff_attendance", `permissions.${resource}`], "update");

async function usersWithAll(org: Id, paths: string[], action: Action): Promise<Id[]> {
  const roles = await Role.find({ org, $or: [{ key: OWNER_KEY }, { $and: paths.map((path) => ({ [path]: action })) }] }, "_id").lean();
  return User.find({ org, status: "active", role: { $in: roles.map((r) => r._id) } }).distinct("_id");
}
