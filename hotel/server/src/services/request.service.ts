import { Types, type FilterQuery } from "mongoose";
import { REQUEST_CATEGORIES, type RequestCategory, type TicketCategory, type TicketPriority } from "../config/enums";
import { can, type AuthUser } from "../middleware/auth";
import { nextNumber } from "../models/counter.model";
import GuestRequest, { type GuestRequestDoc, type IGuestRequest } from "../models/guestRequest.model";
import Room from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import Stay from "../models/stay.model";
import Ticket, { type ITicket, type TicketDoc } from "../models/ticket.model";
import { fail } from "../utils/http";
import { FRONT_DESK, notifyStaff, quietly, staffWith, stayInfo, uniqueIds, userRefs, type Ref } from "./lookup.service";
import { createBlock, releaseBlock } from "./room.service";

type Oid = Types.ObjectId;
type WithId<T> = T & { _id: Oid };
const HOUSEKEEPING: RequestCategory[] = ["towels", "water", "cleaning", "laundry", "repair"];

// ── Maintenance ─────────────────────────────────────────

/** M1 for reading: people without rooms see the tickets they reported. */
export const ticketScope = (user: AuthUser): FilterQuery<ITicket> => (can(user, "rooms", "read") ? {} : { reportedBy: user._id });
/** M1 for changes: maintenance staff work on their own tickets, unassigned ones and ones they reported. */
export const ticketEditScope = (user: AuthUser): FilterQuery<ITicket> =>
  can(user, "reservations", "read") ? {} : { $or: [{ assignee: user._id }, { assignee: null }, { reportedBy: user._id }] };

export async function ticketViews(org: Oid, tickets: WithId<ITicket>[]) {
  const [rooms, users, blocks] = await Promise.all([
    Room.find({ org, _id: { $in: uniqueIds(tickets.map((t) => t.room)) } }).select("number").lean(),
    userRefs(org, tickets.flatMap((t) => [t.assignee, t.reportedBy])),
    RoomBlock.find({ org, status: "active", $or: [{ _id: { $in: uniqueIds(tickets.map((t) => t.block)) } }, { ticket: { $in: tickets.map((t) => t._id) } }] }).select("from to ticket").lean(),
  ]);
  return tickets.map((t) => {
    const room = rooms.find((r) => t.room?.equals(r._id));
    const block = blocks.find((b) => t.block?.equals(b._id) || b.ticket?.equals(t._id));
    return {
      _id: t._id,
      number: t.number,
      room: room ? { _id: room._id, number: room.number } : null,
      area: t.area,
      category: t.category,
      priority: t.priority,
      title: t.title,
      detail: t.detail,
      status: t.status,
      assignee: users.get(String(t.assignee)) ?? null,
      block: block ? { _id: block._id, from: block.from, to: block.to } : null,
      reportedBy: t.reportedBy ? (users.get(String(t.reportedBy))?.name ?? "Staff") : "Guest",
      createdAt: t.createdAt,
      repairedAt: t.repairedAt ?? null,
    };
  });
}

export async function ticketDetail(org: Oid, ticket: WithId<ITicket>) {
  const [[view], users] = await Promise.all([ticketViews(org, [ticket]), userRefs(org, ticket.log.map((l) => l.by))]);
  const nameOf = (by?: Oid | null): string => (by ? (users.get(String(by)) as Ref | undefined)?.name ?? "Staff" : "Guest");
  return { ...view, log: ticket.log.map((l) => ({ at: l.at, by: nameOf(l.by), text: l.text, status: l.status ?? null })) };
}

export type TicketInput = { room?: Oid | null; area?: string; category: TicketCategory; priority: TicketPriority; title: string; detail?: string; block?: { from: string; to: string } | null };

export async function createTicket(org: Oid, input: TicketInput, by: Oid | null): Promise<TicketDoc> {
  const _id = new Types.ObjectId();
  const room = input.room ? await Room.findOne({ org, _id: input.room }).select("number").lean() : null;
  if (input.room && !room) fail(404, "This room was not found.");
  if (!room && !input.area) fail(422, "Choose a room or write where the problem is.");
  if (input.block && !room) fail(422, "Choose the room to block.");
  // The block can be refused when the room is booked, so it comes before the ticket.
  const block = input.block && room ? await createBlock(org, { room: room._id, from: input.block.from, to: input.block.to, reason: input.title, ticket: _id }, by) : null;
  let ticket: TicketDoc;
  try {
    const n = await nextNumber(org, "ticket");
    ticket = await Ticket.create({
      _id,
      org,
      number: `M-${100 + n}`,
      room: room?._id ?? null,
      area: input.area ?? "",
      category: input.category,
      priority: input.priority,
      title: input.title,
      detail: input.detail ?? "",
      block: block?._id ?? null,
      reportedBy: by,
      log: [{ at: new Date(), by, text: block ? "Reported, room blocked" : "Reported", status: "open" }],
    });
  } catch (err) {
    if (block) await releaseBlock(org, block._id).catch((e) => console.error("[maintenance] Block not released:", e));
    throw err;
  }
  if (input.priority === "urgent") void quietly(tellUrgent(org, ticket, room?.number ?? input.area ?? ""));
  return ticket;
}

export const tellUrgent = async (org: Oid, ticket: Pick<TicketDoc, "_id" | "title">, place: string) => {
  const message = { title: `Urgent repair${place ? `: ${/^\d/.test(place) ? `room ${place}` : place}` : ""}`, body: ticket.title, href: `/maintenance/${ticket._id}` };
  // Maintenance staff, plus the people who can close tickets: managers.
  await notifyStaff(org, ["maintenance", "update"], message, { also: await managers(org) });
};

async function managers(org: Oid): Promise<Oid[]> {
  return (await staffWith(org, ["maintenance", "delete"], { managers: true })).map((m) => m._id);
}

// ── Guest requests ──────────────────────────────────────

/** Q1: which kinds of request a role works on. */
export function requestScope(user: AuthUser): FilterQuery<IGuestRequest> {
  if (can(user, "reservations", "read")) return {};
  return { category: { $in: can(user, "housekeeping", "read") ? HOUSEKEEPING : (["repair"] as RequestCategory[]) } };
}

export async function requestViews(org: Oid, requests: WithId<IGuestRequest>[]) {
  const [stays, users] = await Promise.all([stayInfo(org, requests.map((r) => r.stay)), userRefs(org, requests.map((r) => r.handler))]);
  return requests.map((r) => ({
    _id: r._id,
    stay: r.stay,
    roomNumber: stays.get(String(r.stay))?.roomNumber ?? "",
    guestName: stays.get(String(r.stay))?.guestName ?? "",
    category: r.category,
    text: r.text,
    status: r.status,
    source: r.source,
    handler: users.get(String(r.handler)) ?? null,
    createdAt: r.createdAt,
    doneAt: r.doneAt ?? null,
  }));
}

const REQUEST_TITLES: Record<(typeof REQUEST_CATEGORIES)[number], string> = {
  towels: "Towels", water: "Water", cleaning: "Cleaning", laundry: "Laundry", repair: "Repair", wake_up: "Wake-up call", luggage: "Luggage", late_check_out: "Late check-out", other: "Request",
};

export async function createRequest(org: Oid, input: { stay: Oid; category: RequestCategory; text: string; source: "guest" | "staff" }, by: Oid | null): Promise<GuestRequestDoc> {
  const stay = await Stay.findOne({ org, _id: input.stay }).select("room status").lean();
  if (!stay || stay.status === "holding") return fail(404, "This stay was not found.");
  if (stay.status !== "in_house") fail(409, "Requests can be made only while the guest is in the hotel.");
  if (!input.text && input.category === "other") fail(422, "Write what the guest needs.");
  const ticket =
    input.category === "repair"
      ? await createTicket(org, { room: stay.room, category: "other", priority: "normal", title: input.text.slice(0, 80) || "Repair asked for by the guest", detail: input.text }, by)
      : null;
  const request = await GuestRequest.create({ org, stay: input.stay, room: stay.room, category: input.category, text: input.text, source: input.source, ticket: ticket?._id ?? null, createdBy: by });
  void quietly(tellRequest(org, request));
  return request;
}

async function tellRequest(org: Oid, request: GuestRequestDoc) {
  const room = (await stayInfo(org, [request.stay])).get(String(request.stay))?.roomNumber ?? "";
  const message = { title: `${REQUEST_TITLES[request.category]} for room ${room}`, body: request.text, href: "/requests" };
  const housekeeping = HOUSEKEEPING.includes(request.category) ? await staffWith(org, ["housekeeping", "update"], { without: ["reservations", "read"] }) : [];
  const repairs = request.category === "repair" ? await staffWith(org, ["maintenance", "update"], { without: ["reservations", "read"] }) : [];
  await notifyStaff(org, FRONT_DESK, message, { also: [...housekeeping, ...repairs].map((s) => s._id) });
}
