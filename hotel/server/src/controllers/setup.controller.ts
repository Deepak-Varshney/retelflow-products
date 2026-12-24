import type { FilterQuery } from "mongoose";
import { TAX_CODES } from "../config/enums";
import { can } from "../middleware/auth";
import Room, { type IRoom } from "../models/room.model";
import RoomBlock, { type IRoomBlock } from "../models/roomBlock.model";
import RoomNight from "../models/roomNight.model";
import RoomType, { type IRoomType } from "../models/roomType.model";
import TaxRule, { type ITaxRule, type ITaxSlab } from "../models/taxRule.model";
import Ticket from "../models/ticket.model";
import { businessDate } from "../services/day.service";
import { userRefs } from "../services/lookup.service";
import { createBlock, releaseBlock, roomStates } from "../services/room.service";
import { byId, isDuplicate, record, shortDay, whole, type Oid, type Row } from "../utils/hotel";
import { calendarDay, fail, handle, objectId, ok, oneOf, paise, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, today } from "../utils/time";

export const getHotelDay = handle(async (req, res) => {
  const date = await businessDate(req.orgId);
  ok(res, { businessDate: date, auditDue: today() > date });
});

// ── Tax ─────────────────────────────────────────────────

const taxView = ({ _id, code, name, sac, from, slabs }: Row<ITaxRule>) => ({ _id, code, name, sac, from, slabs });

export const listTaxRules = handle(async (req, res) => {
  const rules = await TaxRule.find({ org: req.orgId }).lean();
  rules.sort((a, b) => TAX_CODES.indexOf(a.code) - TAX_CODES.indexOf(b.code) || b.from.localeCompare(a.from));
  ok(res, rules.map(taxView));
});

function readSlabs(value: unknown): ITaxSlab[] {
  if (!Array.isArray(value) || !value.length || value.length > 10) return fail(422, "Add at least one tax slab.");
  const slabs = value.map((item, i) => {
    const slab = record(item);
    const last = i === value.length - 1;
    if (last !== (slab.uptoPaise === null || slab.uptoPaise === undefined)) fail(422, "Only the last slab has no upper limit.");
    return { uptoPaise: last ? null : paise(slab.uptoPaise, "Slab limit", { min: 1 }), rateBps: whole(slab.rateBps, "Tax rate", { max: 10_000 }) };
  });
  if (slabs.some((s, i) => i > 0 && s.uptoPaise !== null && s.uptoPaise <= slabs[i - 1].uptoPaise!)) fail(422, "Each slab limit must be higher than the one before it.");
  return slabs;
}

export const createTaxRule = handle(async (req, res) => {
  const org = req.orgId;
  const code = oneOf(req.body.code, TAX_CODES, "Tax type");
  const from = calendarDay(req.body.from, "Start date");
  const name = text(req.body.name, 80) || fail(422, "Enter a name for this tax rate.");
  const slabs = readSlabs(req.body.slabs);
  const [date, others] = await Promise.all([businessDate(org), TaxRule.exists({ org, code })]);
  if (others && from <= date) fail(422, `Choose a start date after ${shortDay(date)}.`);
  const rule = await TaxRule.create({ org, code, name, sac: text(req.body.sac, 12), from, slabs }).catch((err) =>
    isDuplicate(err) ? fail(409, `There is already a rate that starts on ${shortDay(from)}.`) : Promise.reject(err),
  );
  await logActivity(req, { action: "create", entity: "settings", entityId: rule._id, summary: `Added the tax rate ${name} from ${shortDay(from)}`, after: slabs });
  ok(res, taxView(rule.toObject()), 201);
});

export const deleteTaxRule = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const rule = await TaxRule.findOne({ _id, org }).lean();
  if (!rule) return fail(404, "This tax rate was not found.");
  if (rule.from <= (await businessDate(org))) fail(409, "This rate is already in use. Add a new one with a later start date.");
  await TaxRule.deleteOne({ _id, org });
  await logActivity(req, { action: "delete", entity: "settings", entityId: _id, summary: `Removed the tax rate ${rule.name} from ${shortDay(rule.from)}`, before: rule.slabs });
  ok(res, {});
});

// ── Room types ──────────────────────────────────────────

async function typeViews(org: Oid, filter: FilterQuery<IRoomType> = {}) {
  const [types, counts] = await Promise.all([
    RoomType.find({ ...filter, org }).sort({ sort: 1, name: 1 }).lean(),
    Room.aggregate<{ _id: Oid; count: number }>([{ $match: { org, active: true } }, { $group: { _id: "$type", count: { $sum: 1 } } }]),
  ]);
  return types.map((t) => ({
    _id: t._id,
    name: t.name,
    code: t.code,
    description: t.description,
    amenities: t.amenities,
    baseOccupancy: t.baseOccupancy,
    maxOccupancy: t.maxOccupancy,
    basePaise: t.basePaise,
    weekendPaise: t.weekendPaise,
    extraAdultPaise: t.extraAdultPaise,
    extraChildPaise: t.extraChildPaise,
    sort: t.sort,
    active: t.active,
    roomCount: counts.find((c) => c._id.equals(t._id))?.count ?? 0,
  }));
}

/** Reads only the fields that were sent, on top of what is saved. */
function readType(body: Record<string, unknown>, saved?: IRoomType) {
  const at = <T>(key: keyof IRoomType, read: (value: unknown) => T, fallback: T): T => (key in body ? read(body[key]) : ((saved?.[key] as T | undefined) ?? fallback));
  const money = (label: string) => (value: unknown) => paise(value, label, { max: 10_000_000_00 });
  const type = {
    name: at("name", (v) => text(v, 60), ""),
    code: at("code", (v) => text(v, 6).toUpperCase(), ""),
    description: at("description", (v) => text(v, 1000), ""),
    amenities: at("amenities", (v) => (Array.isArray(v) ? [...new Set(v.map((a) => text(a, 40)).filter(Boolean))].slice(0, 30) : []), []),
    baseOccupancy: at("baseOccupancy", (v) => whole(v, "Guests included", { min: 1, max: 20 }), 2),
    maxOccupancy: at("maxOccupancy", (v) => whole(v, "Most guests allowed", { min: 1, max: 20 }), 2),
    basePaise: at("basePaise", money("Price"), 0),
    weekendPaise: at("weekendPaise", money("Weekend price"), 0),
    extraAdultPaise: at("extraAdultPaise", money("Extra adult price"), 0),
    extraChildPaise: at("extraChildPaise", money("Extra child price"), 0),
    sort: at("sort", (v) => whole(v, "Order", { max: 9999 }), 0),
    active: at("active", (v) => v === true, true),
  };
  if (!saved && !("weekendPaise" in body)) type.weekendPaise = type.basePaise;
  if (!type.name) fail(422, "Enter a name for the room type.");
  if (!/^[A-Z0-9]{2,6}$/.test(type.code)) fail(422, "The code must be 2 to 6 letters or numbers.");
  if (type.maxOccupancy < type.baseOccupancy) fail(422, "Most guests allowed cannot be less than the guests included.");
  return type;
}

const sameCode = (err: unknown): never | Promise<never> => (isDuplicate(err) ? fail(409, "Another room type already uses this code.") : Promise.reject(err));

export const listRoomTypes = handle(async (req, res) => ok(res, await typeViews(req.orgId)));

export const createRoomType = handle(async (req, res) => {
  const org = req.orgId;
  const type = await RoomType.create({ ...readType(record(req.body)), org }).catch(sameCode);
  await logActivity(req, { action: "create", entity: "roomType", entityId: type._id, summary: `Added the room type ${type.name}` });
  ok(res, (await typeViews(org, { _id: type._id }))[0], 201);
});

export const updateRoomType = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const before = await RoomType.findOne({ _id, org }).lean();
  if (!before) return fail(404, "This room type was not found.");
  const changes = readType(record(req.body), before);
  if (before.active && !changes.active && (await Room.exists({ org, type: _id, active: true }))) fail(409, "Rooms still use this type. Move or switch off those rooms first.");
  await RoomType.updateOne({ _id, org }, { $set: changes }).catch(sameCode);
  await logActivity(req, { action: "update", entity: "roomType", entityId: _id, summary: `Changed the room type ${changes.name}`, before, after: changes });
  ok(res, (await typeViews(org, { _id }))[0]);
});

// ── Rooms ───────────────────────────────────────────────

async function roomViews(org: Oid, filter: FilterQuery<IRoom> = {}) {
  const [rooms, types, states] = await Promise.all([Room.find({ ...filter, org }).sort({ sort: 1, number: 1 }).lean(), RoomType.find({ org }, "name code").lean(), roomStates(org)]);
  const typeOf = byId(types);
  return rooms.map((r) => {
    const type = typeOf.get(String(r.type));
    return {
      _id: r._id,
      number: r.number,
      floor: r.floor,
      type: { _id: r.type, name: type?.name ?? "", code: type?.code ?? "" },
      hk: r.hk,
      state: states.get(String(r._id)) ?? "vacant_dirty",
      occupied: Boolean(r.currentStay),
      note: r.note,
      active: r.active,
    };
  });
}

const roomNumber = (value: unknown) => {
  const number = text(value, 12).toUpperCase();
  return /^[A-Z0-9][A-Z0-9 -]*$/.test(number) ? number : fail(422, "Room numbers can have letters, numbers and dashes.");
};
const sortOf = (number: string) => Number(number.replace(/\D/g, "").slice(0, 8)) || 0;

async function activeType(org: Oid, value: unknown) {
  return (await RoomType.findOne({ _id: objectId(value, "Room type"), org, active: true }).lean()) ?? fail(404, "This room type was not found.");
}

export const listRooms = handle(async (req, res) => {
  const filter: FilterQuery<IRoom> = {};
  if (req.query.type) filter.type = objectId(req.query.type, "Room type");
  if (req.query.active) filter.active = oneOf(req.query.active, ["true", "false"] as const, "Active") === "true";
  ok(res, await roomViews(req.orgId, filter));
});

export const createRooms = handle(async (req, res) => {
  const org = req.orgId;
  if (!Array.isArray(req.body.numbers) || !req.body.numbers.length) fail(422, "Enter at least one room number.");
  if (req.body.numbers.length > 100) fail(422, "Add up to 100 rooms at a time.");
  const numbers: string[] = [...new Set((req.body.numbers as unknown[]).map(roomNumber))];
  const type = await activeType(org, req.body.type);
  const taken = await Room.findOne({ org, number: { $in: numbers } }, "number").lean();
  if (taken) fail(409, `Room ${taken.number} already exists.`);
  const base = { org, floor: text(req.body.floor, 20), type: type._id, note: text(req.body.note, 300) };
  const rooms = numbers.map((number) => new Room({ ...base, number, sort: sortOf(number) }));
  const ids = rooms.map((r) => r._id);
  try {
    await Room.insertMany(rooms, { ordered: true });
  } catch (err) {
    await Room.deleteMany({ org, _id: { $in: ids } });
    if (isDuplicate(err)) fail(409, "One of these rooms was just added by someone else. Refresh and try again.");
    throw err;
  }
  await logActivity(req, { action: "create", entity: "room", summary: `Added ${numbers.length === 1 ? "room" : "rooms"} ${numbers.join(", ")}` });
  ok(res, await roomViews(org, { _id: { $in: ids } }), 201);
});

export const updateRoom = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const { body } = req;
  const before = await Room.findOne({ _id, org }).lean();
  if (!before) return fail(404, "This room was not found.");
  const changes: Partial<IRoom> = {};
  if ("number" in body) Object.assign(changes, { number: roomNumber(body.number), sort: sortOf(roomNumber(body.number)) });
  if ("floor" in body) changes.floor = text(body.floor, 20);
  if ("note" in body) changes.note = text(body.note, 300);
  if ("active" in body) {
    changes.active = body.active === true;
    if (!changes.active && !can(req.user, "rooms", "delete")) fail(403, "Your role cannot switch off a room. Ask a manager.");
  }
  if ("type" in body && String(body.type) !== String(before.type)) changes.type = (await activeType(org, body.type))._id;
  if (changes.active && !before.active && !changes.type) await activeType(org, before.type);

  await Room.updateOne({ _id, org }, { $set: changes }).catch((err) => (isDuplicate(err) ? fail(409, `Room ${changes.number} already exists.`) : Promise.reject(err)));
  if (changes.type || (before.active && changes.active === false)) {
    // Checked after the change: a booking made meanwhile checks the room again too, so one of the two always notices.
    const busy = before.currentStay || (await RoomNight.exists({ org, room: _id, date: { $gte: await businessDate(org) } }));
    if (busy) {
      await Room.updateOne({ _id, org }, { $set: { number: before.number, sort: before.sort, floor: before.floor, note: before.note, type: before.type, active: before.active } });
      fail(409, `Room ${before.number} has bookings. Move them first.`);
    }
  }
  await logActivity(req, { action: changes.active === false ? "delete" : "update", entity: "room", entityId: _id, summary: changes.active === false ? `Switched off room ${before.number}` : `Changed room ${before.number}`, before, after: changes });
  ok(res, (await roomViews(org, { _id }))[0]);
});

// ── Blocks ──────────────────────────────────────────────

async function blockViews(org: Oid, filter: FilterQuery<IRoomBlock>) {
  const blocks = await RoomBlock.find({ ...filter, org }).sort({ status: 1, from: 1 }).limit(500).lean();
  const [rooms, users] = await Promise.all([Room.find({ org, _id: { $in: blocks.map((b) => b.room) } }, "number").lean(), userRefs(org, blocks.map((b) => b.createdBy))]);
  const roomOf = byId(rooms);
  return blocks.map((b) => ({
    _id: b._id,
    room: { _id: b.room, number: roomOf.get(String(b.room))?.number ?? "" },
    from: b.from,
    to: b.to,
    reason: b.reason,
    ticket: b.ticket ?? null,
    status: b.status,
    createdBy: users.get(String(b.createdBy)) ?? { _id: "", name: "Guest page" },
    createdAt: b.createdAt,
  }));
}

export const listBlocks = handle(async (req, res) => {
  const from = req.query.from ? calendarDay(req.query.from) : await businessDate(req.orgId);
  const to = req.query.to ? calendarDay(req.query.to) : addDays(from, 90);
  ok(res, await blockViews(req.orgId, { from: { $lt: addDays(to, 1) }, to: { $gt: from } }));
});

export const addBlock = handle(async (req, res) => {
  const org = req.orgId;
  const { body } = req;
  const ticket = body.ticket ? objectId(body.ticket, "Ticket") : undefined;
  if (ticket && !(await Ticket.exists({ _id: ticket, org }))) fail(404, "This ticket was not found.");
  const reason = text(body.reason, 200) || fail(422, "Write why the room is blocked.");
  const block = await createBlock(org, { room: objectId(body.room, "Room"), from: calendarDay(body.from), to: calendarDay(body.to), reason, ticket }, req.user._id);
  if (ticket) await Ticket.updateOne({ _id: ticket, org }, { block: block._id });
  const [view] = await blockViews(org, { _id: block._id });
  await logActivity(req, { action: "create", entity: "roomBlock", entityId: block._id, summary: `Blocked room ${view.room.number} from ${shortDay(block.from)} to ${shortDay(block.to)}: ${reason}` });
  ok(res, view, 201);
});

export const freeBlock = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  await releaseBlock(req.orgId, _id);
  const [view] = await blockViews(req.orgId, { _id });
  await logActivity(req, { action: "update", entity: "roomBlock", entityId: _id, summary: `Released room ${view.room.number}` });
  ok(res, view);
});
