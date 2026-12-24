import { Types } from "mongoose";
import Room, { type IRoom } from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import { isDuplicate, shortDay, type Oid, type Row } from "../utils/hotel";
import { fail } from "../utils/http";
import { addDays, daysBetween } from "../utils/time";

const HOLD_MS = 2 * 60_000;
/** How far to look around a stay when choosing the room that leaves the smallest gaps. */
const GAP_DAYS = 14;

/** Every night from `from` up to, not including, `to`. */
export const nightsOf = (from: string, to: string) => Array.from({ length: Math.max(0, daysBetween(from, to)) }, (_, i) => addDays(from, i));

type Claim = { org: Oid; room: Oid; type: Oid; dates: string[]; kind: "stay" | "block"; holder: Oid };
type Claimed = { ids: Oid[] } | { taken: string };

/**
 * Takes a room for some nights, or none of them. The unique index on room and date decides between two people booking at once.
 * The nights expire in two minutes unless confirmNights() is called.
 */
export async function claimNights({ org, room, type, dates, kind, holder }: Claim): Promise<Claimed> {
  if (!dates.length) return { ids: [] };
  // Resolves once the unique index exists, so the very first booking is protected too.
  await RoomNight.init();
  const sorted = [...dates].sort();
  for (let attempt = 0; ; attempt++) {
    const expiresAt = new Date(Date.now() + HOLD_MS);
    const rows = sorted.map((date) => ({ _id: new Types.ObjectId(), org, room, type, date, kind, holder, expiresAt }));
    const ids = rows.map((r) => r._id);
    try {
      await RoomNight.insertMany(rows, { ordered: true });
      return { ids };
    } catch (err) {
      await releaseNights(org, ids);
      if (!isDuplicate(err)) throw err;
      const held = { org, room, date: { $in: sorted } };
      if (attempt) return { taken: (await RoomNight.findOne(held).sort({ date: 1 }).lean())?.date ?? sorted[0] };
      await RoomNight.deleteMany({ ...held, expiresAt: { $lt: new Date() } });
    }
  }
}

/** Makes claimed nights permanent. False when any of them expired meanwhile; the caller then undoes its work. */
export async function confirmNights(org: Oid, ids: Oid[]): Promise<boolean> {
  if (!ids.length) return true;
  const { matchedCount } = await RoomNight.updateMany({ org, _id: { $in: ids } }, { $unset: { expiresAt: 1 } });
  return matchedCount === ids.length;
}

export const releaseNights = (org: Oid, ids: Oid[]) => RoomNight.deleteMany({ org, _id: { $in: ids } });

/** Active rooms free for every night. The ones that leave the smallest idle gaps around the stay come first. */
export async function freeRooms(org: Oid, from: string, to: string, type?: Oid): Promise<Row<IRoom>[]> {
  const [rooms, nights] = await Promise.all([
    Room.find({ org, active: true, ...(type && { type }) }).lean(),
    RoomNight.find(
      { org, date: { $gte: addDays(from, -GAP_DAYS), $lt: addDays(to, GAP_DAYS) }, ...(type && { type }), $or: [{ expiresAt: null }, { expiresAt: { $gte: new Date() } }] },
      "room date",
    ).lean(),
  ]);
  const around = new Map(rooms.map((r) => [String(r._id), { before: GAP_DAYS, after: GAP_DAYS, busy: false }]));
  for (const { room, date } of nights) {
    const gap = around.get(String(room));
    if (!gap) continue;
    if (date < from) gap.before = Math.min(gap.before, daysBetween(date, from) - 1);
    else if (date >= to) gap.after = Math.min(gap.after, daysBetween(to, date));
    else gap.busy = true;
  }
  const idle = (room: Row<IRoom>) => around.get(String(room._id))!.before + around.get(String(room._id))!.after;
  return rooms.filter((r) => !around.get(String(r._id))!.busy).sort((a, b) => idle(a) - idle(b) || a.sort - b.sort);
}

type Wanted = { org: Oid; type: { _id: Oid; name: string }; room?: Row<IRoom>; from: string; to: string; holder: Oid };

/** Claims the asked room, or the best free one of the type. Stops with a message when there is none. */
export async function claimRoom({ org, type, room, from, to, holder }: Wanted): Promise<{ room: Row<IRoom>; ids: Oid[] }> {
  const dates = nightsOf(from, to);
  const candidates = room ? [room] : await freeRooms(org, from, to, type._id);
  for (const candidate of candidates) {
    const claim = await claimNights({ org, room: candidate._id, type: type._id, dates, kind: "stay", holder });
    if ("taken" in claim) {
      if (room) fail(409, `Room ${room.number} was just booked for ${shortDay(claim.taken)}. Choose another room.`);
      continue;
    }
    // The room may have been switched off after the list above was read.
    if (await Room.exists({ _id: candidate._id, org, active: true, type: type._id })) return { room: candidate, ids: claim.ids };
    await releaseNights(org, claim.ids);
    if (room) fail(409, `Room ${room.number} is not in use. Choose another room.`);
  }
  return fail(409, `No ${type.name} room is free for ${dates.length === 1 ? shortDay(from) : `all ${dates.length} nights`}.`);
}
