import { Types } from "mongoose";
import type { RoomState } from "../config/enums";
import Room from "../models/room.model";
import RoomBlock, { type RoomBlockDoc } from "../models/roomBlock.model";
import RoomNight from "../models/roomNight.model";
import { shortDay, type Oid } from "../utils/hotel";
import { fail } from "../utils/http";
import { daysBetween, today } from "../utils/time";
import { businessDate } from "./day.service";
import { claimNights, confirmNights, nightsOf, releaseNights } from "./night.service";
import { hotelSettings } from "./settings.service";

export type RoomCounts = { total: number; occupied: number; ready: number; dirty: number; cleaning: number; blocked: number };

const MAX_BLOCK_NIGHTS = 366;

/** What every room looks like now, by room id. */
export async function roomStates(org: Oid): Promise<Map<string, RoomState>> {
  const date = await businessDate(org);
  const [rooms, blocks, { requireInspection }] = await Promise.all([
    Room.find({ org }, "hk currentStay").lean(),
    RoomBlock.find({ org, status: "active", from: { $lte: date }, to: { $gt: date } }, "room").lean(),
    hotelSettings(org),
  ]);
  const blocked = new Set(blocks.map((b) => String(b.room)));
  return new Map(
    rooms.map(({ _id, hk, currentStay }): [string, RoomState] => {
      const id = String(_id);
      if (!currentStay && blocked.has(id)) return [id, "blocked"];
      // A vacant room that still needs inspecting is not ready to give to a guest.
      const waiting = hk === "clean" && requireInspection && !currentStay;
      const look = hk === "dirty" ? "dirty" : hk === "cleaning" || waiting ? "cleaning" : "ready";
      return [id, `${currentStay ? "occupied" : "vacant"}_${look}`];
    }),
  );
}

/** Active rooms, each counted once: occupied, blocked, or vacant by state. */
export async function roomCounts(org: Oid): Promise<RoomCounts> {
  const [states, rooms] = await Promise.all([roomStates(org), Room.find({ org, active: true }, "_id").lean()]);
  const counts: RoomCounts = { total: rooms.length, occupied: 0, ready: 0, dirty: 0, cleaning: 0, blocked: 0 };
  for (const { _id } of rooms) {
    const state = states.get(String(_id)) ?? "vacant_dirty";
    if (state === "blocked") counts.blocked++;
    else if (state.startsWith("occupied")) counts.occupied++;
    else counts[state.slice("vacant_".length) as "ready" | "dirty" | "cleaning"]++;
  }
  return counts;
}

export async function createBlock(
  org: Oid,
  input: { room: Oid; from: string; to: string; reason: string; ticket?: Oid },
  by: Oid | null,
): Promise<RoomBlockDoc> {
  const { from, to } = input;
  if (to <= from) fail(422, "The end date must be after the start date.");
  if (daysBetween(from, to) > MAX_BLOCK_NIGHTS) fail(422, "A room can be blocked for up to a year at a time.");
  const date = await businessDate(org);
  if (from < (date < today() ? date : today())) fail(422, "A block cannot start before today.");
  const room = await Room.findOne({ _id: input.room, org, active: true }).lean();
  if (!room) return fail(404, "This room was not found.");

  const holder = new Types.ObjectId();
  const claim = await claimNights({ org, room: room._id, type: room.type, dates: nightsOf(from, to), kind: "block", holder });
  if ("taken" in claim) return fail(409, `Room ${room.number} is taken on ${shortDay(claim.taken)}. Move the booking first or choose other dates.`);
  try {
    const block = await RoomBlock.create({ _id: holder, org, room: room._id, from, to, reason: input.reason, ticket: input.ticket ?? null, createdBy: by });
    if (!(await confirmNights(org, claim.ids))) fail(409, "The room could not be blocked. Try again.");
    return block;
  } catch (err) {
    await releaseNights(org, claim.ids);
    await RoomBlock.deleteOne({ _id: holder, org });
    throw err;
  }
}

/** Frees the nights still ahead. Nights already past stay on record for the reports. */
export async function releaseBlock(org: Oid, id: Oid): Promise<void> {
  const block = await RoomBlock.findOne({ _id: id, org }).lean();
  if (!block) return fail(404, "This block was not found.");
  if (block.status === "released") return;
  await RoomNight.deleteMany({ org, holder: id, date: { $gte: await businessDate(org) } });
  await Room.updateOne({ _id: block.room, org }, { hk: "dirty" });
  await RoomBlock.updateOne({ _id: id, org }, { status: "released" });
}
