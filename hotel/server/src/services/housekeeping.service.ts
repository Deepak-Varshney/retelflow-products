import type { FilterQuery, Types } from "mongoose";
import type { HkState, TaskType } from "../config/enums";
import type { AuthUser } from "../middleware/auth";
import { can } from "../middleware/auth";
import HousekeepingTask, { type IHousekeepingTask } from "../models/housekeepingTask.model";
import Room, { type IRoom } from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import Ticket from "../models/ticket.model";
import User from "../models/user.model";
import { fail, text } from "../utils/http";
import { businessDate } from "./day.service";
import { FRONT_DESK, HOUSEKEEPING_LEAD, isDuplicate, notifyStaff, quietly, staffWith, uniqueIds, userRefs } from "./lookup.service";
import { roomStates } from "./room.service";
import { hotelSettings } from "./settings.service";

type Oid = Types.ObjectId;

/** H1: housekeepers work on their own rooms and on rooms nobody has yet. */
export const ownRoomsOnly = (user: AuthUser) => !can(user, "housekeeping", "create") && !can(user, "reservations", "read");
export const housekeepers = (org: Oid) => staffWith(org, ["housekeeping", "update"], { without: ["reservations", "read"] });

export async function hkRooms(org: Oid, date: string, filter: FilterQuery<IRoom> = {}) {
  const rooms = await Room.find({ ...filter, org, active: true }).lean();
  const ids = rooms.map((r) => r._id);
  if (!ids.length) return [];
  const [types, tasks, stays, tickets, blocks, states] = await Promise.all([
    RoomType.find({ org }).select("name").lean(),
    HousekeepingTask.find({ org, date, room: { $in: ids } }).lean(),
    Stay.find({ org, room: { $in: ids }, $or: [{ status: "in_house" }, { status: "booked", checkIn: { $lte: date } }] }).select("room status checkIn checkOut adults children extraBeds eta").lean(),
    Ticket.aggregate<{ _id: Oid; count: number }>([{ $match: { org, room: { $in: ids }, status: { $nin: ["repaired", "closed"] } } }, { $group: { _id: "$room", count: { $sum: 1 } } }]),
    RoomBlock.find({ org, room: { $in: ids }, status: "active", from: { $lte: date }, to: { $gt: date } }).select("room to").lean(),
    roomStates(org),
  ]);
  const users = await userRefs(org, tasks.map((t) => t.assignee));
  const typeName = new Map(types.map((t) => [String(t._id), t.name]));
  const taskOf = new Map(tasks.map((t) => [String(t.room), t]));
  const ticketsOf = new Map(tickets.map((t) => [String(t._id), t.count]));
  const blockOf = new Map(blocks.map((b) => [String(b.room), b.to]));
  const inHouse = new Map(stays.filter((s) => s.status === "in_house").map((s) => [String(s.room), s]));
  const arriving = new Map(stays.filter((s) => s.status === "booked").map((s) => [String(s.room), s]));
  return rooms
    .sort((a, b) => a.sort - b.sort || a.number.localeCompare(b.number, "en", { numeric: true }))
    .map((room) => {
      const key = String(room._id);
      const task = taskOf.get(key);
      const here = inHouse.get(key);
      const next = arriving.get(key);
      const people = here ?? next;
      return {
        _id: room._id,
        number: room.number,
        floor: room.floor,
        typeName: typeName.get(String(room.type)) ?? "",
        hk: room.hk,
        state: states.get(key) ?? (`${room.currentStay ? "occupied" : "vacant"}_${room.hk === "inspected" || room.hk === "clean" ? "ready" : room.hk}` as const),
        note: room.note,
        task: task
          ? {
              _id: task._id,
              type: task.type,
              status: task.status,
              assignee: users.get(String(task.assignee)) ?? null,
              startedAt: task.startedAt ?? null,
              doneAt: task.doneAt ?? null,
              skipReason: task.skipReason ?? null,
              note: task.note,
            }
          : null,
        arrivingToday: Boolean(next),
        departingToday: Boolean(here && here.checkOut <= date),
        eta: next?.eta ?? "",
        people: people ? { adults: people.adults, children: people.children, extraBeds: people.extraBeds } : null,
        openTickets: ticketsOf.get(key) ?? 0,
        blockedUntil: blockOf.get(key) ?? null,
      };
    });
}
export type HkRoomView = Awaited<ReturnType<typeof hkRooms>>[number];

/** The caller's rooms and the ones nobody has, in the order worth cleaning them. */
export async function hkMine(org: Oid, me: Oid) {
  const date = await businessDate(org);
  const all = await hkRooms(org, date);
  const isMine = (r: HkRoomView) => r.task?.assignee?._id === String(me);
  const finished = (r: HkRoomView) => r.task?.status === "done" || r.task?.status === "skipped";
  const rooms = all.filter((r) => isMine(r) || (r.task ? !r.task.assignee : r.hk === "dirty" || r.hk === "cleaning"));
  // Lower comes first: started, then vacant rooms with a guest on the way, then empty rooms, then rooms still in use.
  const rank = (r: HkRoomView) => {
    if (finished(r)) return 100;
    if (r.task?.status === "doing" && isMine(r)) return 0;
    const occupied = r.state.startsWith("occupied");
    return (r.state === "blocked" ? 40 : occupied ? (r.departingToday ? 30 : 20) : r.arrivingToday ? 5 : 10) + (isMine(r) ? 0 : 2);
  };
  rooms.sort((a, b) => rank(a) - rank(b));
  const next = rooms.find((r) => !finished(r) && r.state !== "blocked");
  return { date, done: rooms.filter(finished).length, total: rooms.length, next: next?._id ?? null, rooms };
}

/** Counts cover every room, so they can double as filters. */
export async function hkBoard(org: Oid, filter: { floor?: string; hk?: HkState; assignee?: string } = {}) {
  const date = await businessDate(org);
  const [rooms, staff] = await Promise.all([hkRooms(org, date), housekeepers(org)]);
  const count = (test: (r: HkRoomView) => boolean) => rooms.filter(test).length;
  return {
    date,
    counts: {
      dirty: count((r) => r.hk === "dirty"),
      cleaning: count((r) => r.hk === "cleaning"),
      clean: count((r) => r.hk === "clean"),
      inspected: count((r) => r.hk === "inspected"),
      blocked: count((r) => r.state === "blocked"),
      skipped: count((r) => r.task?.status === "skipped"),
    },
    staff: staff.map((s) => {
      const theirs = rooms.filter((r) => r.task?.assignee?._id === String(s._id));
      return { _id: s._id, name: s.name, assigned: theirs.length, done: theirs.filter((r) => r.task?.status === "done").length };
    }),
    rooms: rooms.filter(
      (r) =>
        (!filter.floor || r.floor === filter.floor) &&
        (!filter.hk || r.hk === filter.hk) &&
        (!filter.assignee || (filter.assignee === "none" ? !r.task?.assignee : r.task?.assignee?._id === filter.assignee)),
    ),
  };
}

/** What kind of clean a room needs today when nobody has planned one. */
async function plainType(org: Oid, room: Pick<IRoom, "currentStay">, date: string): Promise<TaskType> {
  if (!room.currentStay) return "touch_up";
  const stay = await Stay.findOne({ org, _id: room.currentStay }).select("checkOut").lean();
  return stay && stay.checkOut <= date ? "departure" : "stayover";
}

async function setTask(org: Oid, room: Oid, date: string, set: Partial<IHousekeepingTask>, type: TaskType) {
  const run = () =>
    HousekeepingTask.findOneAndUpdate({ org, room, date }, { $set: set, ...(set.type ? {} : { $setOnInsert: { type } }) }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return run().catch((err) => (isDuplicate(err) ? run() : Promise.reject(err)));
}

const MOVES: Record<HkState, HkState[]> = { cleaning: ["dirty"], clean: ["dirty", "cleaning"], inspected: ["clean"], dirty: ["cleaning", "clean", "inspected"] };

export async function changeRoom(org: Oid, roomId: Oid, change: { hk?: HkState; skip?: IHousekeepingTask["skipReason"]; note?: string }, user: AuthUser) {
  const date = await businessDate(org);
  const [room, task] = await Promise.all([Room.findOne({ org, _id: roomId, active: true }).lean(), HousekeepingTask.findOne({ org, room: roomId, date }).lean()]);
  if (!room) return fail(404, "This room was not found.");
  const limited = ownRoomsOnly(user);
  if (limited && task?.assignee && !task.assignee.equals(user._id)) fail(403, `Room ${room.number} is given to someone else.`);

  const { hk } = change;
  const refuse = (current: HkState): never => fail(409, current === hk ? `Room ${room.number} is already ${current}.` : `Room ${room.number} is ${current}. Refresh and try again.`);
  if (hk) {
    if (hk === "inspected" && !can(user, "housekeeping", "create")) fail(403, "Your role cannot inspect rooms.");
    if (hk === "inspected" && room.hk !== "clean" && room.hk !== "inspected") fail(409, `Room ${room.number} is ${room.hk}. It must be clean before it is inspected.`);
    if (!MOVES[hk].includes(room.hk)) refuse(room.hk);
  }
  const type = await plainType(org, room, date);
  if (limited && !task?.assignee) {
    // Two people can press at once: only one of them gets the room.
    const mine = await setTaskIfFree(org, roomId, date, user._id, type);
    if (!mine) fail(409, `Someone else has just taken room ${room.number}.`);
  }

  const now = new Date();
  const note = change.note === undefined ? {} : { note: text(change.note, 300) };
  if (hk) {
    const moved = await Room.findOneAndUpdate({ org, _id: roomId, hk: { $in: MOVES[hk] } }, { $set: { hk } });
    if (!moved) refuse((await Room.findOne({ org, _id: roomId }).select("hk").lean())?.hk ?? room.hk);
    if (hk === "cleaning") await setTask(org, roomId, date, { ...note, status: "doing", startedAt: now, doneAt: null, skipReason: null }, type);
    if (hk === "clean") await setTask(org, roomId, date, { ...note, status: "done", doneAt: now, skipReason: null, ...(task?.startedAt ? {} : { startedAt: now }) }, type);
    if (hk === "inspected") await setTask(org, roomId, date, { ...note, status: "done", inspectedBy: user._id, ...(task?.doneAt ? {} : { doneAt: now }) }, type);
    if (hk === "dirty") {
      const reopened: Partial<IHousekeepingTask> = { ...note, status: "todo", startedAt: null, doneAt: null, inspectedBy: null, skipReason: null };
      await setTask(org, roomId, date, room.hk === "cleaning" ? reopened : { ...reopened, type: "touch_up" }, type);
    }
    if (hk === "clean" || hk === "inspected") void quietly(tellIfReady(org, room, hk, date));
  } else if (change.skip) {
    await setTask(org, roomId, date, { ...note, status: "skipped", skipReason: change.skip }, type);
  } else {
    await setTask(org, roomId, date, note, type);
  }
  const [view] = await hkRooms(org, date, { _id: roomId });
  return { view, before: room.hk };
}

/** Gives an unassigned room to someone. False when another person already has it. */
async function setTaskIfFree(org: Oid, room: Oid, date: string, me: Oid, type: TaskType): Promise<boolean> {
  try {
    await HousekeepingTask.findOneAndUpdate({ org, room, date, assignee: null }, { $set: { assignee: me }, $setOnInsert: { type } }, { upsert: true, setDefaultsOnInsert: true });
    return true;
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    return Boolean(await HousekeepingTask.exists({ org, room, date, assignee: me }));
  }
}

async function tellIfReady(org: Oid, room: IRoom & { _id: Oid }, hk: HkState, date: string) {
  const { requireInspection } = await hotelSettings(org);
  if (room.currentStay || (requireInspection && hk !== "inspected") || (!requireInspection && hk !== "clean")) return;
  if (!(await Stay.exists({ org, room: room._id, status: "booked", checkIn: { $lte: date } }))) return;
  await notifyStaff(org, FRONT_DESK, { title: `Room ${room.number} is ready`, body: "The next guest arrives today.", href: "/front-desk" });
}

export async function assignRooms(org: Oid, rooms: Oid[], assignee: Oid | null, type?: TaskType): Promise<void> {
  const date = await businessDate(org);
  const [found, stays] = await Promise.all([
    Room.find({ org, _id: { $in: rooms }, active: true }).select("currentStay").lean(),
    Stay.find({ org, status: "in_house", room: { $in: rooms }, checkOut: { $lte: date } }).select("room").lean(),
  ]);
  if (found.length !== rooms.length) fail(404, "Some of these rooms were not found.");
  const leaving = new Set(stays.map((s) => String(s.room)));
  const plan = (room: (typeof found)[number]): TaskType => type ?? (!room.currentStay ? "touch_up" : leaving.has(String(room._id)) ? "departure" : "stayover");
  const write = () =>
    HousekeepingTask.bulkWrite(
      found.map((room) => ({
        updateOne: {
          filter: { org, room: room._id, date },
          update: type ? { $set: { assignee, type } } : { $set: { assignee }, $setOnInsert: { type: plan(room) } },
          upsert: true,
        },
      })),
    );
  await write().catch((err) => (isDuplicate(err) ? write() : Promise.reject(err)));
}

/** After check-out: the room is dirty and today's clean becomes a departure clean. */
export async function roomVacated(org: Oid, room: Oid): Promise<void> {
  const date = await businessDate(org);
  const doc = await Room.findOneAndUpdate({ org, _id: room }, { $set: { hk: "dirty" } });
  const task = await setTask(org, room, date, { type: "departure", status: "todo", startedAt: null, doneAt: null, inspectedBy: null, skipReason: null }, "departure");
  void quietly(
    notifyStaff(org, HOUSEKEEPING_LEAD, { title: `Room ${doc?.number ?? ""} is empty`, body: "The guest has checked out. It needs a departure clean.", href: "/housekeeping" }, { also: task.assignee ? [task.assignee] : [] }),
  );
}

/** Night audit step 5: occupied rooms need a clean again, and tomorrow's list is made. Running it twice adds nothing. */
export async function rollTasks(org: Oid, from: string, to: string): Promise<void> {
  await Room.updateMany({ org, active: true, currentStay: { $ne: null } }, { $set: { hk: "dirty" } });
  const [rooms, stays, blocks, previous] = await Promise.all([
    Room.find({ org, active: true, hk: { $in: ["dirty", "cleaning"] } }).select("currentStay").lean(),
    Stay.find({ org, status: "in_house" }).select("room checkOut").lean(),
    RoomBlock.find({ org, status: "active", from: { $lte: to }, to: { $gt: to } }).select("room").lean(),
    HousekeepingTask.find({ org, date: from, assignee: { $ne: null } }).select("room assignee").lean(),
  ]);
  const active = await User.find({ org, status: "active", _id: { $in: uniqueIds(previous.map((t) => t.assignee)) } }).select("_id").lean();
  const working = new Set(active.map((u) => String(u._id)));
  const leaves = new Map(stays.map((s) => [String(s.room), s.checkOut]));
  const blocked = new Set(blocks.map((b) => String(b.room)));
  const assigneeOf = new Map(previous.filter((t) => working.has(String(t.assignee))).map((t) => [String(t.room), t.assignee ?? null]));
  const tasks = rooms.flatMap((room) => {
    const key = String(room._id);
    const checkOut = leaves.get(key);
    if (!checkOut && blocked.has(key)) return [];
    const type: TaskType = !checkOut ? "touch_up" : checkOut <= to ? "departure" : "stayover";
    return [{ updateOne: { filter: { org, room: room._id, date: to }, update: { $setOnInsert: { type, status: "todo" as const, assignee: assigneeOf.get(key) ?? null } }, upsert: true } }];
  });
  if (tasks.length) await HousekeepingTask.bulkWrite(tasks);
}
