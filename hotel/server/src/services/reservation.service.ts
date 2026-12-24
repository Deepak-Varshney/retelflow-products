import crypto from "crypto";
import { Types } from "mongoose";
import type { BillingMode, PaymentMethod, ReservationStatus, Source } from "../config/enums";
import { can, type AuthUser } from "../middleware/auth";
import { nextNumber } from "../models/counter.model";
import Folio from "../models/folio.model";
import Guest, { type GuestDoc } from "../models/guest.model";
import RatePlan, { type IRatePlan } from "../models/ratePlan.model";
import Reservation, { type IReservation } from "../models/reservation.model";
import Room, { type IRoom } from "../models/room.model";
import RoomType, { type IRoomType } from "../models/roomType.model";
import Stay, { type INightPrice } from "../models/stay.model";
import User from "../models/user.model";
import { byId, isDuplicate, nightsText, rupees, shortDay, sum, type Oid, type Row } from "../utils/hotel";
import { fail } from "../utils/http";
import { withLock } from "../utils/lock";
import { daysBetween } from "../utils/time";
import { discardHolding } from "./cleanup.service";
import { createFolio, recordPayment } from "./folio.service";
import { findOrCreateGuest, type GuestInput } from "./guest.service";
import { FRONT_DESK, notifyStaff, quietly } from "./lookup.service";
import { claimRoom, confirmNights, nightsOf } from "./night.service";
import { checkDiscount, checkOccupancy, pricing, type ManualPrice } from "./rate.service";
import { hotelSettings } from "./settings.service";
import { checkArrival, checkDates } from "./stay-change.service";
import { bookingMoney, LIVE, masterFolio, refreshReservation, stayRows, veilStay } from "./stay.service";

export type LineInput = { type: Oid; ratePlan: Oid; room?: Oid; rooms: number; adults: number; children: number; infants: number; extraBeds?: number; manual?: ManualPrice };
export type BookingInput = {
  clientKey: string;
  guest: { _id: Oid } | GuestInput;
  checkIn: string;
  checkOut: string;
  lines: LineInput[];
  source: Source;
  sourceRef?: string;
  groupName?: string;
  company?: string;
  billing?: BillingMode;
  eta?: string;
  notes?: string;
  deposit?: { amountPaise: number; method: PaymentMethod; reference?: string };
};

export const MAX_ROOMS = 20;

type Priced = Omit<LineInput, "type" | "ratePlan" | "room" | "rooms" | "manual"> & {
  type: Row<IRoomType>;
  plan: Row<IRatePlan>;
  room?: Row<IRoom>;
  extraBeds: number;
  nights: INightPrice[];
};

/** Checks and prices every room asked for, one entry per room. Give a user to hold them to their discount limit. */
export async function priceLines(org: Oid, checkIn: string, checkOut: string, lines: LineInput[], user?: AuthUser | null): Promise<Priced[]> {
  checkDates(checkIn, checkOut);
  await checkArrival(org, checkIn);
  if (!lines.length) fail(422, "Choose at least one room.");
  if (sum(lines, (l) => l.rooms) > MAX_ROOMS) fail(422, `A booking can have up to ${MAX_ROOMS} rooms.`);
  const [types, plans, rooms, prices] = await Promise.all([
    RoomType.find({ org, _id: { $in: lines.map((l) => l.type) }, active: true }).lean(),
    RatePlan.find({ org, _id: { $in: lines.map((l) => l.ratePlan) }, active: true }).lean(),
    Room.find({ org, _id: { $in: lines.flatMap((l) => (l.room ? [l.room] : [])) }, active: true }).lean(),
    pricing(org, checkIn, checkOut),
  ]);
  const [typeOf, planOf, roomOf] = [byId(types), byId(plans), byId(rooms)];
  const dates = nightsOf(checkIn, checkOut);
  return lines.flatMap(({ type: typeId, ratePlan, room: roomId, rooms: count, manual, ...line }) => {
    const type = typeOf.get(String(typeId)) ?? fail(404, "This room type was not found.");
    const plan = planOf.get(String(ratePlan)) ?? fail(404, "This rate plan was not found.");
    const room = roomId ? (roomOf.get(String(roomId)) ?? fail(404, "This room was not found.")) : undefined;
    if (room && !room.type.equals(type._id)) fail(422, `Room ${room.number} is not a ${type.name} room.`);
    if (room && count > 1) fail(422, "Choose one room per line when picking room numbers.");
    checkOccupancy(type, line);
    prices.checkMinNights(type._id, checkIn, dates.length);
    const normal = dates.map((date) => prices.night(type, plan, date, line));
    const nights = manual ? dates.map((date) => prices.manual(date, manual)) : normal;
    if (manual && user) checkDiscount(user, prices.settings, normal, nights);
    const one: Priced = { ...line, type, plan, room, extraBeds: line.extraBeds ?? Math.max(0, line.adults - type.baseOccupancy), nights };
    return Array.from({ length: count }, () => one);
  });
}

export async function quote(org: Oid, checkIn: string, checkOut: string, lines: LineInput[]) {
  const priced = await priceLines(org, checkIn, checkOut, lines);
  const rows = priced.map(({ type, plan, adults, children, infants, nights }) => {
    const taxablePaise = sum(nights, (n) => n.taxablePaise);
    const totalPaise = sum(nights, (n) => n.totalPaise);
    return { type: { _id: type._id, name: type.name }, ratePlan: { _id: plan._id, name: plan.name }, adults, children, infants, nights, taxablePaise, taxPaise: totalPaise - taxablePaise, totalPaise };
  });
  return {
    checkIn,
    checkOut,
    nights: daysBetween(checkIn, checkOut),
    lines: rows,
    taxablePaise: sum(rows, (r) => r.taxablePaise),
    taxPaise: sum(rows, (r) => r.taxPaise),
    totalPaise: sum(rows, (r) => r.totalPaise),
  };
}

const billTo = (guest: GuestDoc, company = "") => ({
  name: guest.name,
  company: company || guest.company,
  gstin: guest.gstin,
  address: guest.address,
  stateName: guest.stateName,
  stateCode: guest.gstin.slice(0, 2),
});

type Placement = {
  reservation: Oid;
  guest: GuestDoc;
  company?: string;
  checkIn: string;
  checkOut: string;
  eta?: string;
  batchKey?: string;
  /** Saves the booking itself, as "holding". Left out when rooms are added to one that exists. */
  save?: () => Promise<unknown>;
  master?: boolean;
};

/**
 * Claims a room for every line, saves the stays and their bills, then makes the nights permanent.
 * Until the last step everything is "holding"; any failure removes all of it.
 */
async function placeStays(org: Oid, lines: Priced[], { reservation, guest, company, checkIn, checkOut, eta = "", batchKey, save, master }: Placement): Promise<Oid[]> {
  const ids = lines.map(() => new Types.ObjectId());
  const nights: Oid[] = [];
  try {
    const rooms: Row<IRoom>[] = [];
    // Lines with a chosen room go first, so an automatic pick never takes it.
    const order = lines.map((_, i) => i).sort((a, b) => Number(Boolean(lines[b].room)) - Number(Boolean(lines[a].room)));
    for (const i of order) {
      const claim = await claimRoom({ org, type: lines[i].type, room: lines[i].room, from: checkIn, to: checkOut, holder: ids[i] });
      rooms[i] = claim.room;
      nights.push(...claim.ids);
    }
    await save?.();
    await Stay.insertMany(
      lines.map((line, i) => ({
        _id: ids[i],
        org,
        reservation,
        guest: guest._id,
        occupants: [guest._id],
        room: rooms[i]._id,
        type: line.type._id,
        roomLocked: Boolean(line.room),
        ratePlan: line.plan._id,
        mealPlan: line.plan.mealPlan,
        checkIn,
        checkOut,
        adults: line.adults,
        children: line.children,
        infants: line.infants,
        extraBeds: line.extraBeds,
        status: "holding" as const,
        nightPrices: line.nights,
        eta,
        batchKey,
        guestToken: crypto.randomBytes(32).toString("base64url"),
      })),
    );
    if (master) await createFolio(org, { reservation, type: "master", label: "Group bill", billTo: billTo(guest, company) });
    for (const stay of ids) await createFolio(org, { reservation, stay, type: "stay", label: "Room bill", billTo: billTo(guest, company) });
    if (!(await confirmNights(org, nights))) fail(409, "This took too long and the rooms were released. Try again.");
    const done = await Stay.updateMany({ org, _id: { $in: ids }, status: "holding" }, { status: "booked" });
    if (done.matchedCount !== ids.length) fail(409, "The booking could not be saved. Try again.");
    if (save && !(await Reservation.updateOne({ _id: reservation, org, status: "holding" }, { status: "confirmed" })).matchedCount) fail(409, "The booking could not be saved. Try again.");
    return ids;
  } catch (err) {
    // If this fails too, the nights expire by themselves and the 5-minute cleanup removes the rest.
    await discardHolding(org, ids, save && reservation).catch((failed) => console.error("[booking] cleanup failed:", failed));
    throw err;
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The booking this form already made. Waits for it when the same form was sent twice at once. */
async function firstResult(org: Oid, clientKey: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const found = await Reservation.findOne({ org, clientKey }).lean();
    if (!found || found.status !== "holding") return found;
    await pause(150);
  }
  return fail(409, "This booking is still being saved. Try again in a moment.");
}

function checkDeposit({ deposit, company }: BookingInput, totalPaise: number) {
  if (!deposit) return;
  if (deposit.amountPaise > totalPaise) fail(422, `Only ${rupees(totalPaise)} is due on this booking.`);
  if (!deposit.reference && deposit.method === "upi") fail(422, "Enter the UPI reference number.");
  if (!deposit.reference && ["card", "bank", "cheque"].includes(deposit.method)) fail(422, "Enter the payment reference number.");
  if (deposit.method === "credit" && !company) fail(422, "Enter who will pay.");
}

/** The same id every time for one form. */
const idFor = (org: Oid, clientKey: string) => new Types.ObjectId(crypto.createHash("sha256").update(`${org}:${clientKey}`).digest("hex").slice(0, 24));

/** Safe to repeat: the payment has its own key. */
async function takeDeposit(org: Oid, reservation: Row<IReservation>, { clientKey, deposit, company }: BookingInput, by: Oid | null) {
  if (!deposit) return;
  const bills = await Folio.find({ org, reservation: reservation._id }, "type").sort({ _id: 1 }).lean();
  const bill = bills.find((b) => b.type === "master") ?? bills[0];
  if (bill) await recordPayment(org, bill._id, { ...deposit, clientKey: `${clientKey}:deposit`, kind: "deposit", dueFrom: company }, by);
}

export async function createReservation(org: Oid, input: BookingInput, by: Oid | null, user?: AuthUser | null): Promise<Row<IReservation>> {
  const { clientKey, checkIn, checkOut } = input;
  const existing = await firstResult(org, clientKey);
  if (existing) {
    await takeDeposit(org, existing, input, by);
    return existing;
  }
  const [lines, { roundToRupee }] = await Promise.all([priceLines(org, checkIn, checkOut, input.lines, user), hotelSettings(org)]);
  const total = sum(lines, (l) => sum(l.nights, (n) => n.totalPaise));
  checkDeposit(input, roundToRupee ? Math.round(total / 100) * 100 : total);
  const guest = await findOrCreateGuest(org, input.guest, idFor(org, clientKey));

  const _id = new Types.ObjectId();
  const billing = input.billing ?? "each";
  const save = async () =>
    Reservation.create({
      _id,
      org,
      number: `R-${1000 + (await nextNumber(org, "reservation"))}`,
      clientKey,
      guest: guest._id,
      groupName: input.groupName ?? "",
      company: input.company ?? "",
      source: input.source,
      sourceRef: input.sourceRef ?? "",
      billing,
      notes: input.notes ?? "",
      status: "holding",
      checkIn,
      checkOut,
      createdBy: by,
    });
  try {
    await placeStays(org, lines, { reservation: _id, guest, company: input.company, checkIn, checkOut, eta: input.eta, save, master: billing === "master" });
  } catch (err) {
    // The same form sent twice at once: the other request has the rooms, so its booking is the answer.
    if (!isDuplicate(err) && (err as { status?: number }).status !== 409) throw err;
    await pause(300);
    const twin = await firstResult(org, clientKey);
    if (!twin) throw err;
    await takeDeposit(org, twin, input, by);
    return twin;
  }
  const reservation = (await Reservation.findOne({ _id, org }).lean())!;
  await takeDeposit(org, reservation, input, by);
  void quietly(
    notifyStaff(org, FRONT_DESK, {
      title: `New booking ${reservation.number}`,
      body: `${guest.name}, ${lines.length} ${lines.length === 1 ? "room" : "rooms"}, ${nightsText(daysBetween(checkIn, checkOut))} from ${shortDay(checkIn)}`,
      href: `/reservations/${_id}`,
    }),
  );
  return reservation;
}

export async function addRooms(org: Oid, id: Oid, input: { clientKey: string; checkIn: string; checkOut: string; lines: LineInput[] }, user: AuthUser): Promise<number> {
  const added = await withLock(Reservation, org, id, async (reservation) => {
    if (reservation.status === "holding") fail(404, "This booking was not found.");
    if (await Stay.exists({ org, reservation: id, batchKey: input.clientKey, status: { $ne: "holding" } })) return 0;
    if (reservation.status === "completed" || reservation.status === "cancelled") fail(409, "This booking is finished. Make a new one.");
    if ((await Stay.countDocuments({ org, reservation: id })) + sum(input.lines, (l) => l.rooms) > MAX_ROOMS) fail(422, `A booking can have up to ${MAX_ROOMS} rooms.`);
    const [lines, guest] = await Promise.all([priceLines(org, input.checkIn, input.checkOut, input.lines, user), Guest.findOne({ _id: reservation.guest, org })]);
    if (!guest) return fail(404, "This guest was not found.");
    await placeStays(org, lines, { reservation: id, guest, company: reservation.company, checkIn: input.checkIn, checkOut: input.checkOut, batchKey: input.clientKey });
    return lines.length;
  });
  await refreshReservation(org, id);
  return added;
}

// ── Reading ─────────────────────────────────────────────

export async function reservationRows(org: Oid, reservations: Row<IReservation>[], user: AuthUser) {
  if (!reservations.length) return [];
  const ids = reservations.map((r) => r._id);
  const [guests, stays, money] = await Promise.all([
    Guest.find({ org, _id: { $in: reservations.map((r) => r.guest) } }, "name phone tags").lean(),
    Stay.find({ org, reservation: { $in: ids }, status: { $ne: "holding" } }, "reservation room status").lean(),
    bookingMoney(org, ids),
  ]);
  const rooms = byId(await Room.find({ org, _id: { $in: stays.map((s) => s.room) } }, "number").lean());
  const guestOf = byId(guests);
  return reservations.map((r) => {
    const all = stays.filter((s) => s.reservation.equals(r._id));
    const kept = all.filter((s) => [...LIVE, "checked_out"].includes(s.status));
    const shown = kept.length ? kept : all;
    const bills = money.filter((m) => m.folio.reservation.equals(r._id));
    const guest = guestOf.get(String(r.guest));
    const row = {
      _id: r._id,
      number: r.number,
      groupName: r.groupName,
      guest: { _id: r.guest, name: guest?.name ?? "", phone: guest?.phone ?? "", tags: guest?.tags ?? [] },
      source: r.source,
      sourceRef: r.sourceRef,
      status: r.status as ReservationStatus,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      rooms: shown.length,
      roomNumbers: shown.map((s) => rooms.get(String(s.room))?.number ?? "").sort(),
      totalPaise: sum(bills, (b) => b.totalPaise),
      paidPaise: sum(bills, (b) => b.paidPaise),
      balancePaise: sum(bills, (b) => b.balancePaise),
      createdAt: r.createdAt,
    };
    return can(user, "guests", "read") ? row : { ...veilStay(user, row), totalPaise: 0, paidPaise: 0 };
  });
}

export async function reservationDetail(org: Oid, id: Oid, user: AuthUser) {
  const reservation = await Reservation.findOne({ _id: id, org, status: { $ne: "holding" } }).lean();
  if (!reservation) return fail(404, "This booking was not found.");
  const [[row], stays, master, author] = await Promise.all([
    reservationRows(org, [reservation], user),
    stayRows(org, { reservation: id }),
    masterFolio(org, id),
    reservation.createdBy ? User.findOne({ _id: reservation.createdBy, org }, "name").lean() : null,
  ]);
  return {
    ...row,
    billing: reservation.billing,
    notes: reservation.notes,
    company: reservation.company,
    stays: stays.map((s) => veilStay(user, s)),
    masterFolio: can(user, "guests", "read") ? master : null,
    createdBy: author ? { _id: author._id, name: author.name } : null,
  };
}
