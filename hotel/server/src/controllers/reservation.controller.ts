import type { FilterQuery } from "mongoose";
import { BILLING_MODES, PAYMENT_METHODS, RESERVATION_STATUSES, SOURCES } from "../config/enums";
import { can } from "../middleware/auth";
import Guest from "../models/guest.model";
import Reservation, { type IReservation } from "../models/reservation.model";
import { availability, calendar } from "../services/calendar.service";
import { businessDate } from "../services/day.service";
import { addRooms, createReservation, MAX_ROOMS, quote, reservationDetail, reservationRows, type BookingInput, type LineInput } from "../services/reservation.service";
import { checkDates } from "../services/stay-change.service";
import { nightsText, record, shortDay, whole } from "../utils/hotel";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { daysBetween } from "../utils/time";

export const readKey = (value: unknown) => text(value, 80) || fail(400, "Refresh the page and try again.");

function readLines(value: unknown): LineInput[] {
  if (!Array.isArray(value) || !value.length) return fail(422, "Choose at least one room.");
  if (value.length > MAX_ROOMS) fail(422, `A booking can have up to ${MAX_ROOMS} rooms.`);
  return value.map((item) => {
    const line = record(item);
    const manual = line.manualPaise !== undefined && line.manualPaise !== null && line.manualPaise !== "";
    return {
      type: objectId(line.type, "Room type"),
      ratePlan: objectId(line.ratePlan, "Rate plan"),
      room: line.room ? objectId(line.room, "Room") : undefined,
      rooms: whole(line.rooms, "Number of rooms", { min: 1, max: MAX_ROOMS, fallback: 1 }),
      adults: whole(line.adults, "Adults", { min: 1, max: 20 }),
      children: whole(line.children, "Children", { max: 20, fallback: 0 }),
      infants: whole(line.infants, "Infants", { max: 10, fallback: 0 }),
      extraBeds: line.extraBeds === undefined || line.extraBeds === null ? undefined : whole(line.extraBeds, "Extra beds", { max: 10 }),
      manual: manual ? { paise: paise(line.manualPaise, "Price per night"), includesTax: line.manualIncludesTax === true } : undefined,
    };
  });
}

function readGuest(value: unknown): BookingInput["guest"] {
  const guest = record(value);
  if (guest._id) return { _id: objectId(guest._id, "Guest") };
  if (!text(guest.name, 120)) fail(422, "Enter the guest's name.");
  if (!text(guest.phone, 24)) fail(422, "Enter the guest's phone number.");
  return { name: text(guest.name, 120), phone: text(guest.phone, 24), email: text(guest.email, 120), nationality: text(guest.nationality, 60) };
}

export const getAvailability = handle(async (req, res) => {
  const checkIn = calendarDay(req.query.checkIn, "Check-in");
  const checkOut = calendarDay(req.query.checkOut, "Check-out");
  checkDates(checkIn, checkOut);
  ok(res, await availability(req.orgId, checkIn, checkOut));
});

export const getQuote = handle(async (req, res) => {
  ok(res, await quote(req.orgId, calendarDay(req.body.checkIn, "Check-in"), calendarDay(req.body.checkOut, "Check-out"), readLines(req.body.lines)));
});

export const getCalendar = handle(async (req, res) => {
  const from = req.query.from ? calendarDay(req.query.from) : await businessDate(req.orgId);
  const days = Number(oneOf(req.query.days ?? "14", ["7", "14", "30"] as const, "Days"));
  ok(res, await calendar(req.orgId, from, days, req.user));
});

export const listReservations = handle(async (req, res) => {
  const org = req.orgId;
  const { skip, limit } = page(req);
  const { query } = req;
  const filter: FilterQuery<IReservation> = { org, status: query.status ? oneOf(query.status, RESERVATION_STATUSES, "Status") : { $ne: "holding" } };
  if (query.source) filter.source = oneOf(query.source, SOURCES, "Source");
  if (query.from || query.to) filter.checkIn = { ...(query.from && { $gte: calendarDay(query.from) }), ...(query.to && { $lte: calendarDay(query.to) }) };
  if (text(query.search)) {
    const search = rx(query.search);
    const phone = rx(text(query.search, 24).replace(/[\s()-]/g, ""));
    const guests = await Guest.find({ org, $or: [{ name: search }, ...(can(req.user, "guests", "read") ? [{ phone }] : [])] }, "_id").limit(300).lean();
    filter.$or = [{ number: search }, { sourceRef: search }, { groupName: search }, { guest: { $in: guests.map((g) => g._id) } }];
  }
  // Coming arrivals read best in date order, everything else newest first.
  const sort: Record<string, 1 | -1> = query.from || query.status === "confirmed" ? { checkIn: 1, _id: 1 } : { createdAt: -1, _id: -1 };
  const [rows, total] = await Promise.all([Reservation.find(filter).sort(sort).skip(skip).limit(limit).lean(), Reservation.countDocuments(filter)]);
  list(res, await reservationRows(org, rows, req.user), total, req);
});

export const book = handle(async (req, res) => {
  const { body } = req;
  const deposit = body.deposit ? record(body.deposit) : null;
  if (deposit && !can(req.user, "payments", "create")) fail(403, "Your role cannot take payments.");
  const input: BookingInput = {
    clientKey: readKey(body.clientKey),
    guest: readGuest(body.guest),
    checkIn: calendarDay(body.checkIn, "Check-in"),
    checkOut: calendarDay(body.checkOut, "Check-out"),
    lines: readLines(body.lines),
    source: oneOf(body.source, SOURCES, "Source"),
    sourceRef: text(body.sourceRef, 60),
    groupName: text(body.groupName, 100),
    company: text(body.company, 120),
    billing: body.billing ? oneOf(body.billing, BILLING_MODES, "Billing") : "each",
    eta: text(body.eta, 40),
    notes: text(body.notes, 1000),
    deposit: deposit
      ? { amountPaise: paise(deposit.amountPaise, "Deposit", { min: 1 }), method: oneOf(deposit.method, PAYMENT_METHODS, "Payment method"), reference: text(deposit.reference, 80) }
      : undefined,
  };
  const reservation = await createReservation(req.orgId, input, req.user._id, req.user);
  const detail = await reservationDetail(req.orgId, reservation._id, req.user);
  await logActivity(req, {
    action: "create",
    entity: "reservation",
    entityId: reservation._id,
    summary: `Booked ${reservation.number} for ${detail.guest.name}, ${nightsText(daysBetween(input.checkIn, input.checkOut))} from ${shortDay(input.checkIn)}`,
  });
  ok(res, detail, 201);
});

export const getReservation = handle(async (req, res) => ok(res, await reservationDetail(req.orgId, objectId(req.params.id), req.user)));

export const updateReservation = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const { body } = req;
  const before = await Reservation.findOne({ _id, org, status: { $ne: "holding" } }).lean();
  if (!before) return fail(404, "This booking was not found.");
  const changes: Partial<IReservation> = {};
  if ("guest" in body) {
    changes.guest = objectId(body.guest, "Guest");
    if (!(await Guest.exists({ _id: changes.guest, org }))) fail(404, "This guest was not found.");
  }
  if ("groupName" in body) changes.groupName = text(body.groupName, 100);
  if ("company" in body) changes.company = text(body.company, 120);
  if ("source" in body) changes.source = oneOf(body.source, SOURCES, "Source");
  if ("sourceRef" in body) changes.sourceRef = text(body.sourceRef, 60);
  if ("notes" in body) changes.notes = text(body.notes, 1000);
  await Reservation.updateOne({ _id, org }, { $set: changes });
  await logActivity(req, { action: "update", entity: "reservation", entityId: _id, summary: `Changed the details of ${before.number}`, before, after: changes });
  ok(res, await reservationDetail(org, _id, req.user));
});

export const addReservationRooms = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const { body } = req;
  const added = await addRooms(
    org,
    _id,
    { clientKey: readKey(body.clientKey), checkIn: calendarDay(body.checkIn, "Check-in"), checkOut: calendarDay(body.checkOut, "Check-out"), lines: readLines(body.lines) },
    req.user,
  );
  const detail = await reservationDetail(org, _id, req.user);
  if (added) await logActivity(req, { action: "update", entity: "reservation", entityId: _id, summary: `Added ${added} ${added === 1 ? "room" : "rooms"} to ${detail.number}` });
  ok(res, detail);
});
