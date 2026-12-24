import type { FilterQuery } from "mongoose";
import {
  HK_STATES, REQUEST_CATEGORIES, REQUEST_STATUSES, SKIP_REASONS, TASK_TYPES, TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, type RequestStatus,
} from "../config/enums";
import { can } from "../middleware/auth";
import GuestRequest, { type IGuestRequest } from "../models/guestRequest.model";
import Room from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import Ticket, { type ITicket } from "../models/ticket.model";
import { assignRooms, changeRoom, hkBoard, hkMine, housekeepers } from "../services/housekeeping.service";
import { quietly, searchStays, staffWith } from "../services/lookup.service";
import { notify } from "../services/notify.service";
import { createRequest, createTicket, requestScope, requestViews, tellUrgent, ticketDetail, ticketEditScope, ticketScope, ticketViews } from "../services/request.service";
import { releaseBlock } from "../services/room.service";
import { record } from "../utils/hotel";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ── Rooms ───────────────────────────────────────────────

export const mine = handle(async (req, res) => ok(res, await hkMine(req.orgId, req.user._id)));

export const board = handle(async (req, res) => {
  if (!can(req.user, "housekeeping", "create") && !can(req.user, "reservations", "read")) fail(403, "You do not have access to this");
  const { floor, hk, assignee } = req.query;
  ok(
    res,
    await hkBoard(req.orgId, {
      floor: text(floor, 40) || undefined,
      hk: hk ? oneOf(hk, HK_STATES, "Room state") : undefined,
      assignee: assignee ? (assignee === "none" ? "none" : String(objectId(assignee, "Person"))) : undefined,
    }),
  );
});

export const patchRoom = handle(async (req, res) => {
  const { hk, skip, note } = req.body;
  const change = {
    ...(hk ? { hk: oneOf(hk, HK_STATES, "Room state") } : {}),
    ...(skip ? { skip: oneOf(skip, SKIP_REASONS, "Reason") } : {}),
    ...(note !== undefined && note !== null ? { note: text(note, 300) } : {}),
  };
  if (!Object.keys(change).length) fail(400, "Nothing to change.");
  const { view, before } = await changeRoom(req.orgId, objectId(req.params.roomId, "Room"), change, req.user);
  if (change.hk || change.skip)
    await logActivity(req, {
      action: "update",
      entity: "room",
      entityId: view._id,
      summary: change.hk ? `Room ${view.number} is ${change.hk}, was ${before}` : `Room ${view.number} could not be cleaned: ${change.skip?.replaceAll("_", " ")}`,
    });
  ok(res, view);
});

export const assign = handle(async (req, res) => {
  const { rooms, assignee, type } = req.body;
  if (!Array.isArray(rooms) || !rooms.length || rooms.length > 500) return fail(422, "Choose at least one room.");
  const ids = [...new Map(rooms.map((r) => [String(r), objectId(r, "Room")])).values()];
  const person = assignee ? (await housekeepers(req.orgId)).find((s) => String(s._id) === text(assignee, 40)) : null;
  if (assignee && !person) fail(422, "Choose someone from housekeeping.");
  await assignRooms(req.orgId, ids, person?._id ?? null, type ? oneOf(type, TASK_TYPES, "Kind of clean") : undefined);
  if (person && !person._id.equals(req.user._id)) await notify({ org: req.orgId, users: [person._id], title: `${plural(ids.length, "room")} for you`, body: `Given by ${req.user.name}`, href: "/housekeeping" });
  await logActivity(req, { action: "update", entity: "room", summary: person ? `Gave ${plural(ids.length, "room")} to ${person.name}` : `Took ${plural(ids.length, "room")} off the assigned list` });
  ok(res, await hkBoard(req.orgId));
});

export const staff = handle(async (req, res) => ok(res, (await housekeepers(req.orgId)).map(({ _id, name }) => ({ _id, name }))));

// ── Maintenance ─────────────────────────────────────────

export const listTickets = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const { status, room, search } = req.query;
  const and: FilterQuery<ITicket>[] = [{ org }, ticketScope(req.user)];
  if (status) and.push({ status: oneOf(status, TICKET_STATUSES, "Status") });
  if (req.query.mine === "true" || req.query.mine === "1") and.push({ $or: [{ assignee: req.user._id }, { reportedBy: req.user._id }] });
  if (room) and.push({ room: objectId(room, "Room") });
  if (text(search)) {
    const q = rx(search);
    const rooms = await Room.find({ org, number: q }).select("_id").limit(100).lean();
    and.push({ $or: [{ number: q }, { title: q }, { area: q }, { room: { $in: rooms.map((r) => r._id) } }] });
  }
  const filter: FilterQuery<ITicket> = { $and: and };
  // Work still to do first, urgent on top ("urgent" sorts after "normal" and "low").
  const [rows, total] = await Promise.all([
    Ticket.aggregate<ITicket & { _id: ITicket["org"] }>([
      { $match: filter },
      { $addFields: { finished: { $in: ["$status", ["repaired", "closed"]] } } },
      { $sort: { finished: 1, priority: -1, createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
    ]),
    Ticket.countDocuments(filter),
  ]);
  list(res, await ticketViews(org, rows), total, req);
});

export const addTicket = handle(async (req, res) => {
  const { body } = req;
  const block = body.block ? record(body.block) : null;
  if (block && !can(req.user, "maintenance", "update")) fail(403, "Your role cannot block rooms.");
  const ticket = await createTicket(
    req.orgId,
    {
      room: body.room ? objectId(body.room, "Room") : null,
      area: text(body.area, 80),
      category: oneOf(body.category, TICKET_CATEGORIES, "Kind of problem"),
      priority: oneOf(body.priority ?? "normal", TICKET_PRIORITIES, "Priority"),
      title: text(body.title, 120) || fail(422, "Write what is wrong."),
      detail: text(body.detail, 1000),
      block: block ? { from: calendarDay(block.from, "Start date"), to: calendarDay(block.to, "End date") } : null,
    },
    req.user._id,
  );
  await logActivity(req, { action: "create", entity: "ticket", entityId: ticket._id, summary: `Reported ${ticket.number}: ${ticket.title}` });
  ok(res, (await ticketViews(req.orgId, [ticket.toObject()]))[0], 201);
});

export const getTicket = handle(async (req, res) => {
  const ticket = await Ticket.findOne({ $and: [{ org: req.orgId, _id: objectId(req.params.id, "Ticket") }, ticketScope(req.user)] }).lean();
  ok(res, await ticketDetail(req.orgId, ticket ?? fail(404, "This ticket was not found.")));
});

export const editTicket = handle(async (req, res) => {
  const org = req.orgId;
  const { body, user } = req;
  const scope = { $and: [{ org, _id: objectId(req.params.id, "Ticket") }, ticketScope(user), ticketEditScope(user)] };
  const ticket = await Ticket.findOne(scope).lean();
  if (!ticket) return fail(404, "This ticket was not found.");
  const set: Partial<ITicket> = {};
  const lines: string[] = [];

  const status = body.status ? oneOf(body.status, TICKET_STATUSES, "Status") : undefined;
  if (status && status !== ticket.status) {
    if ((status === "closed" || ticket.status === "closed") && !can(user, "maintenance", "delete")) fail(403, "Ask a manager to close or reopen this ticket.");
    set.status = status;
    set.repairedAt = status === "repaired" ? new Date() : status === "closed" ? ticket.repairedAt : null;
  }
  if (body.priority) {
    const priority = oneOf(body.priority, TICKET_PRIORITIES, "Priority");
    if (priority !== ticket.priority) {
      set.priority = priority;
      lines.push(`Priority set to ${priority}`);
    }
  }
  if ("assignee" in body) {
    const id = text(body.assignee, 40);
    const person = id ? ((await staffWith(org, ["maintenance", "update"], { managers: true })).find((s) => String(s._id) === id) ?? fail(422, "Choose someone who works on repairs.")) : null;
    if (String(person?._id ?? "") !== String(ticket.assignee ?? "")) {
      set.assignee = person?._id ?? null;
      lines.push(person ? `Given to ${person.name}` : "Nobody is assigned");
    }
  } else if (set.status === "in_progress" && !ticket.assignee) set.assignee = user._id;

  const note = text(body.note, 500);
  if (note) lines.push(note);
  if (body.releaseBlock === true) {
    const blocks = await RoomBlock.find({ org, status: "active", $or: [{ _id: ticket.block ?? null }, { ticket: ticket._id }] }).select("_id").lean();
    for (const block of blocks) await releaseBlock(org, block._id);
    if (blocks.length) lines.push("Room released");
    set.block = null;
  }
  const saved = await Ticket.findOneAndUpdate(
    // The assignee is checked again, so two people cannot both take a free ticket.
    { ...scope, status: ticket.status, assignee: ticket.assignee ?? null },
    { $set: set, ...(lines.length || set.status ? { $push: { log: { at: new Date(), by: user._id, text: lines.join(". "), status: set.status ?? null } } } : {}) },
    { new: true },
  ).lean();
  if (!saved) return fail(409, "Someone else has just changed this ticket. Refresh and try again.");

  if (saved.status === "repaired") await GuestRequest.updateMany({ org, ticket: ticket._id, status: { $in: ["open", "accepted"] } }, { $set: { status: "done", doneAt: new Date(), handler: user._id } });
  if (set.assignee && !set.assignee.equals(user._id)) await notify({ org, users: [set.assignee], title: `Repair for you: ${saved.title}`, body: `${saved.number}, given by ${user.name}`, href: `/maintenance/${saved._id}` });
  const view = await ticketDetail(org, saved);
  if (set.priority === "urgent") void quietly(tellUrgent(org, saved, view.room?.number ?? saved.area));
  if (Object.keys(set).length || lines.length)
    await logActivity(req, { action: "update", entity: "ticket", entityId: saved._id, summary: `${saved.number}: ${[set.status?.replace("_", " "), ...lines].filter(Boolean).join(". ") || "updated"}` });
  ok(res, view);
});

export const ticketStaff = handle(async (req, res) =>
  ok(res, (await staffWith(req.orgId, ["maintenance", "update"], { without: ["reservations", "read"] })).map(({ _id, name }) => ({ _id, name }))),
);

// ── Guest requests ──────────────────────────────────────

export const listRequests = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const and: FilterQuery<IGuestRequest>[] = [{ org: req.orgId }, requestScope(req.user)];
  const status = req.query.status ? oneOf(req.query.status, REQUEST_STATUSES, "Status") : null;
  if (status) and.push({ status });
  if (text(req.query.search)) and.push({ stay: { $in: await searchStays(req.orgId, rx(req.query.search)) } });
  const filter: FilterQuery<IGuestRequest> = { $and: and };
  const waiting = status === "open" || status === "accepted";
  const [rows, total] = await Promise.all([GuestRequest.find(filter).sort({ createdAt: waiting ? 1 : -1 }).skip(skip).limit(limit).lean(), GuestRequest.countDocuments(filter)]);
  list(res, await requestViews(req.orgId, rows), total, req);
});

export const addRequest = handle(async (req, res) => {
  const request = await createRequest(
    req.orgId,
    { stay: objectId(req.body.stay, "Stay"), category: oneOf(req.body.category, REQUEST_CATEGORIES, "Kind of request"), text: text(req.body.text, 300), source: "staff" },
    req.user._id,
  );
  const [view] = await requestViews(req.orgId, [request.toObject()]);
  await logActivity(req, { action: "create", entity: "request", entityId: request._id, summary: `Logged a request for room ${view.roomNumber}` });
  ok(res, view, 201);
});

const REQUEST_FROM: Record<RequestStatus, RequestStatus[]> = { open: [], accepted: ["open"], done: ["open", "accepted"], cancelled: ["open", "accepted"] };

export const editRequest = handle(async (req, res) => {
  const { user } = req;
  const status = oneOf(req.body.status, REQUEST_STATUSES, "Status");
  if (status === "cancelled" && !can(user, "requests", "delete")) fail(403, "Your role cannot cancel requests.");
  const scope = { $and: [{ org: req.orgId, _id: objectId(req.params.id, "Request") }, requestScope(user)] };
  const found = await GuestRequest.findOne(scope).lean();
  if (!found) return fail(404, "This request was not found.");
  const saved = await GuestRequest.findOneAndUpdate(
    { ...scope, status: { $in: REQUEST_FROM[status] } },
    { $set: { status, ...(status === "accepted" || (status === "done" && !found.handler) ? { handler: user._id } : {}), ...(status === "done" ? { doneAt: new Date() } : {}) } },
    { new: true },
  ).lean();
  const current = saved ?? (await GuestRequest.findOne(scope).lean()) ?? found;
  const [view] = await requestViews(req.orgId, [current]);
  if (!saved && (current.status !== status || (status === "accepted" && !current.handler?.equals(user._id))))
    fail(409, current.status === "accepted" ? `${view.handler?.name ?? "Someone else"} is already on it.` : `This request is already ${current.status}.`);
  if (saved) await logActivity(req, { action: "update", entity: "request", entityId: saved._id, summary: `Request for room ${view.roomNumber}: ${status}` });
  ok(res, view);
});
