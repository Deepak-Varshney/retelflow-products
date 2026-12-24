import type { Types } from "mongoose";
import { OWNER_KEY, type Action } from "../config/actions";
import type { MealPlan } from "../config/enums";
import Guest from "../models/guest.model";
import Reservation from "../models/reservation.model";
import Role from "../models/role.model";
import Room from "../models/room.model";
import Stay, { type IStay } from "../models/stay.model";
import User from "../models/user.model";
import { notify } from "./notify.service";

type Oid = Types.ObjectId;
export type Ref = { _id: string; name: string };
export type StayInfo = {
  _id: Oid;
  reservation: Oid;
  reservationNumber: string;
  guest: Oid;
  guestName: string;
  room: Oid;
  roomNumber: string;
  checkIn: string;
  checkOut: string;
  status: IStay["status"];
  mealPlan: MealPlan;
};

/** The distinct ids in a list, without the empty ones. */
export const uniqueIds = (ids: (Oid | null | undefined)[]): Oid[] => [...new Map(ids.filter((id): id is Oid => Boolean(id)).map((id) => [String(id), id])).values()];

/** The names shown next to a stay on bills, orders and requests, in one round of queries. */
export async function stayInfo(org: Oid, ids: (Oid | null | undefined)[]): Promise<Map<string, StayInfo>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return new Map();
  const stays = await Stay.find({ org, _id: { $in: wanted } }).select("reservation guest room checkIn checkOut status mealPlan").lean();
  const [guests, rooms, reservations] = await Promise.all([
    Guest.find({ org, _id: { $in: uniqueIds(stays.map((s) => s.guest)) } }).select("name").lean(),
    Room.find({ org, _id: { $in: uniqueIds(stays.map((s) => s.room)) } }).select("number").lean(),
    Reservation.find({ org, _id: { $in: uniqueIds(stays.map((s) => s.reservation)) } }).select("number").lean(),
  ]);
  const guestName = new Map(guests.map((g) => [String(g._id), g.name]));
  const roomNumber = new Map(rooms.map((r) => [String(r._id), r.number]));
  const number = new Map(reservations.map((r) => [String(r._id), r.number]));
  return new Map(
    stays.map((s) => [
      String(s._id),
      {
        _id: s._id,
        reservation: s.reservation,
        reservationNumber: number.get(String(s.reservation)) ?? "",
        guest: s.guest,
        guestName: guestName.get(String(s.guest)) ?? "",
        room: s.room,
        roomNumber: roomNumber.get(String(s.room)) ?? "",
        checkIn: s.checkIn,
        checkOut: s.checkOut,
        status: s.status,
        mealPlan: s.mealPlan,
      },
    ]),
  );
}

export async function userRefs(org: Oid, ids: (Oid | null | undefined)[]): Promise<Map<string, Ref>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return new Map();
  const users = await User.find({ org, _id: { $in: wanted } }).select("name").lean();
  return new Map(users.map((u) => [String(u._id), { _id: String(u._id), name: u.name }]));
}

/** Stays whose guest name or room number matches a search. */
export async function searchStays(org: Oid, search: RegExp): Promise<Oid[]> {
  const [guests, rooms] = await Promise.all([Guest.find({ org, name: search }).select("_id").limit(300).lean(), Room.find({ org, number: search }).select("_id").limit(50).lean()]);
  if (!guests.length && !rooms.length) return [];
  const stays = await Stay.find({ org, $or: [{ guest: { $in: guests.map((g) => g._id) } }, { room: { $in: rooms.map((r) => r._id) } }] }).sort({ checkIn: -1 }).select("_id").limit(1000).lean();
  return stays.map((s) => s._id);
}

type Permission = [resource: string, action: Action];
export type StaffMember = { _id: Oid; name: string; roleName: string };

/** Active staff whose role has a permission. Owner and manager roles hold nearly everything, so they are left out unless asked for. */
export async function staffWith(org: Oid, [resource, action]: Permission, { without, managers = false }: { without?: Permission; managers?: boolean } = {}): Promise<StaffMember[]> {
  const roles = await Role.find({ org }).select("key name permissions").lean();
  const has = (role: (typeof roles)[number], res: string, act: Action) => role.key === OWNER_KEY || Boolean(role.permissions?.[res]?.includes(act));
  const wanted = roles.filter((r) => has(r, resource, action) && !(without && has(r, ...without)) && (managers || ![OWNER_KEY, "manager"].includes(r.key)));
  const roleName = new Map(wanted.map((r) => [String(r._id), r.name]));
  const users = await User.find({ org, status: "active", role: { $in: wanted.map((r) => r._id) } }).select("name role").sort({ name: 1 }).lean();
  return users.map((u) => ({ _id: u._id, name: u.name, roleName: roleName.get(String(u.role)) ?? "" }));
}

/** Tells the people who do this work. A small hotel without that role still hears about it, through the owner and managers. */
export async function notifyStaff(org: Oid, permission: Permission, message: { title: string; body?: string; href?: string }, options: { without?: Permission; also?: Oid[] } = {}) {
  let staff = await staffWith(org, permission, options);
  if (!staff.length) staff = await staffWith(org, permission, { managers: true });
  await notify({ org, users: uniqueIds([...staff.map((s) => s._id), ...(options.also ?? [])]), ...message });
}
/** Runs a notification after the work is saved. Failing to notify never fails the action. */
export const quietly = (job: Promise<unknown>) => job.then(() => undefined, (err) => console.error("[notify]", err));

export const FRONT_DESK: Permission = ["stays", "create"];
export const HOUSEKEEPING_LEAD: Permission = ["housekeeping", "create"];
export const KITCHEN: Permission = ["orders", "update"];

export const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000;
