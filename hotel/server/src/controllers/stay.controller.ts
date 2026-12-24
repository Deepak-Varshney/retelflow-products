import crypto from "crypto";
import type { Request, Response } from "express";
import type { FilterQuery } from "mongoose";
import { ID_TYPES, PAYMENT_METHODS, STAY_STATUSES, VISIT_PURPOSES } from "../config/enums";
import { can } from "../middleware/auth";
import Guest from "../models/guest.model";
import Org from "../models/org.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import Stay, { type IStay } from "../models/stay.model";
import { checkIn, checkOut, checkOutPreview, postDueNights, type CheckInInput, type OccupantInput } from "../services/front-desk.service";
import { GENDERS } from "../services/guest.service";
import { sendMessage } from "../services/notify.service";
import { hotelSettings } from "../services/settings.service";
import { changeDates, changeRates, editStay, endStay, feePreview, mayWaive, moveOptions, moveStay, reinstateStay, type StayEdit } from "../services/stay-change.service";
import { guestUrl, linkMessage, stayDetail, stayRows, veilStay } from "../services/stay.service";
import { nightsText, record, rupees, shortDay, whole } from "../utils/hotel";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { readKey } from "./reservation.controller";

/** Logs the change against the stay, so it shows in the timeline, and sends the stay back. */
async function done(req: Request, res: Response, action: string, summary: string, extra: { before?: unknown; after?: unknown } = {}) {
  const id = objectId(req.params.id);
  await logActivity(req, { action, entity: "stay", entityId: id, summary, ...extra });
  ok(res, await stayDetail(req.orgId, id, req.user));
}

export const listStays = handle(async (req, res) => {
  const org = req.orgId;
  const { skip, limit } = page(req);
  const { query } = req;
  const filter: FilterQuery<IStay> = { org, status: query.status ? oneOf(query.status, STAY_STATUSES, "Status") : { $ne: "holding" } };
  if (query.on) {
    const on = calendarDay(query.on);
    Object.assign(filter, { checkIn: { $lte: on }, checkOut: { $gte: on } });
  }
  if (text(query.search)) {
    const search = rx(query.search);
    const phone = rx(text(query.search, 24).replace(/[\s()-]/g, ""));
    const [guests, rooms, reservations] = await Promise.all([
      Guest.find({ org, $or: [{ name: search }, ...(can(req.user, "guests", "read") ? [{ phone }] : [])] }, "_id").limit(300).lean(),
      Room.find({ org, number: search }, "_id").limit(100).lean(),
      Reservation.find({ org, $or: [{ number: search }, { groupName: search }] }, "_id").limit(300).lean(),
    ]);
    const ids = (rows: { _id: unknown }[]) => ({ $in: rows.map((r) => r._id) });
    filter.$or = [{ guest: ids(guests) }, { room: ids(rooms) }, { reservation: ids(reservations) }];
  }
  const sort: Record<string, 1 | -1> = query.status === "booked" || query.status === "in_house" ? { checkIn: 1, _id: 1 } : { checkIn: -1, _id: -1 };
  const [rows, total] = await Promise.all([stayRows(org, filter, { sort, skip, limit }), Stay.countDocuments(filter)]);
  list(res, rows.map((row) => veilStay(req.user, row)), total, req);
});

export const getStay = handle(async (req, res) => ok(res, await stayDetail(req.orgId, objectId(req.params.id), req.user)));

export const updateStay = handle(async (req, res) => {
  const { body } = req;
  const edit: StayEdit = {};
  if ("adults" in body) edit.adults = whole(body.adults, "Adults", { min: 1, max: 20 });
  if ("children" in body) edit.children = whole(body.children, "Children", { max: 20 });
  if ("infants" in body) edit.infants = whole(body.infants, "Infants", { max: 10 });
  if ("extraBeds" in body) edit.extraBeds = whole(body.extraBeds, "Extra beds", { max: 10 });
  if ("eta" in body) edit.eta = text(body.eta, 40);
  if ("notes" in body) edit.notes = text(body.notes, 1000);
  if ("roomLocked" in body) edit.roomLocked = body.roomLocked === true;
  if ("ratePlan" in body) edit.ratePlan = objectId(body.ratePlan, "Rate plan");
  if ("occupants" in body) edit.occupants = Array.isArray(body.occupants) ? body.occupants.slice(0, 20).map((id: unknown) => objectId(id, "Guest")) : [];
  await editStay(req.orgId, objectId(req.params.id), edit);
  await done(req, res, "update", "Changed the stay details", { after: edit });
});

// ── Check-in ────────────────────────────────────────────

function readOccupant(value: unknown): OccupantInput {
  const person = record(value);
  const name = text(person.name, 120) || fail(422, "Enter the name of every guest.");
  const identity = person.identity ? record(person.identity) : null;
  const foreign = person.foreign ? record(person.foreign) : null;
  return {
    guest: person.guest ? objectId(person.guest, "Guest") : undefined,
    name,
    phone: text(person.phone, 24),
    email: text(person.email, 120),
    nationality: text(person.nationality, 60) || "Indian",
    gender: oneOf(text(person.gender, 10), GENDERS, "Gender"),
    address: text(person.address, 300),
    identity: identity
      ? {
          type: oneOf(identity.type, ID_TYPES, "ID type"),
          number: text(identity.number, 40) || fail(422, `Enter the ID number of ${name}.`),
          expiry: identity.expiry ? calendarDay(identity.expiry, "ID expiry date") : undefined,
          country: text(identity.country, 60),
        }
      : undefined,
    foreign: foreign
      ? {
          passportNumber: text(foreign.passportNumber, 40),
          visaNumber: text(foreign.visaNumber, 40),
          visaType: text(foreign.visaType, 60),
          oci: foreign.oci === true,
          arrivedFrom: text(foreign.arrivedFrom, 120),
          purpose: oneOf(foreign.purpose, VISIT_PURPOSES, "Purpose of visit"),
          previousStay: text(foreign.previousStay, 200),
          contactPhone: text(foreign.contactPhone, 24),
          contactEmail: text(foreign.contactEmail, 120),
          remarks: text(foreign.remarks, 500),
        }
      : undefined,
  };
}

export const doCheckIn = handle(async (req, res) => {
  const { body } = req;
  if (!Array.isArray(body.occupants) || !body.occupants.length) fail(422, "Add the main guest.");
  const deposit = body.deposit ? record(body.deposit) : null;
  if (deposit && !can(req.user, "payments", "create")) fail(403, "Your role cannot take payments.");
  const input: CheckInInput = {
    occupants: (body.occupants as unknown[]).slice(0, 20).map(readOccupant),
    room: body.room ? objectId(body.room, "Room") : undefined,
    addEarlyFee: body.addEarlyFee === true,
    allowDirty: body.allowDirty === true,
    deposit: deposit
      ? {
          clientKey: readKey(deposit.clientKey),
          amountPaise: paise(deposit.amountPaise, "Deposit", { min: 1 }),
          method: oneOf(deposit.method, PAYMENT_METHODS, "Payment method"),
          reference: text(deposit.reference, 80),
          dueFrom: text(deposit.dueFrom, 120),
        }
      : undefined,
  };
  if (input.occupants.some((p) => p.identity || p.foreign) && !can(req.user, "identity", "create")) fail(403, "Your role cannot save guest IDs. Ask a manager.");
  const { room } = await checkIn(req.orgId, objectId(req.params.id), input, req.user._id);
  await done(req, res, "update", `Checked in ${input.occupants[0].name} to room ${room}`);
});

// ── Changes ─────────────────────────────────────────────

export const updateDates = handle(async (req, res) => {
  const dates = { checkIn: req.body.checkIn ? calendarDay(req.body.checkIn, "Check-in") : undefined, checkOut: calendarDay(req.body.checkOut, "Check-out") };
  await changeDates(req.orgId, objectId(req.params.id), dates);
  await done(req, res, "update", `Changed the dates: ${dates.checkIn ? `${shortDay(dates.checkIn)} to ` : "leaving "}${shortDay(dates.checkOut)}`);
});

export const getMoveOptions = handle(async (req, res) => ok(res, await moveOptions(req.orgId, objectId(req.params.id))));

export const move = handle(async (req, res) => {
  const reprice = req.body.reprice === true;
  const moved = await moveStay(req.orgId, objectId(req.params.id), objectId(req.body.room, "Room"), reprice);
  const reason = text(req.body.reason, 200);
  await done(req, res, "update", `Moved from room ${moved.from} to ${moved.to}${reprice ? " with new prices" : ""}${reason ? `: ${reason}` : ""}`);
});

export const updateRates = handle(async (req, res) => {
  const { body } = req;
  const reason = text(body.reason, 200) || fail(422, "Write why the price is changing.");
  const change = {
    from: calendarDay(body.from, "First night"),
    to: calendarDay(body.to, "Last night"),
    nightlyPaise: paise(body.nightlyPaise, "Price per night"),
    includesTax: body.includesTax === true,
  };
  await changeRates(req.orgId, objectId(req.params.id), change, req.user);
  const span = change.from === change.to ? `night of ${shortDay(change.from)}` : `nights ${shortDay(change.from)} to ${shortDay(change.to)}`;
  await done(req, res, "update", `Set ${rupees(change.nightlyPaise)} ${change.includesTax ? "with tax" : "before tax"} for the ${span}: ${reason}`);
});

const readKind = (value: unknown) => oneOf(value, ["cancel", "no_show"] as const, "Reason");

export const cancelPreview = handle(async (req, res) => {
  const preview = await feePreview(req.orgId, objectId(req.params.id), readKind(req.query.kind ?? "cancel"));
  ok(res, can(req.user, "guests", "read") ? preview : { feeTaxablePaise: 0, feeTaxPaise: 0, feeTotalPaise: 0, paidPaise: 0, refundPaise: 0, rule: preview.rule });
});

export const cancel = handle(async (req, res) => {
  const kind = readKind(req.body.kind);
  const reason = text(req.body.reason, 300) || (kind === "cancel" ? fail(422, "Write why the booking is cancelled.") : "Did not arrive");
  const waiveFee = req.body.waiveFee === true;
  if (waiveFee) mayWaive(req.user);
  const fee = await endStay(req.orgId, objectId(req.params.id), { kind, reason, waiveFee }, req.user._id);
  await done(req, res, "delete", `${kind === "cancel" ? "Cancelled the room" : "Marked as a no-show"}: ${reason}${waiveFee ? " (fee waived)" : fee ? ` (fee ${rupees(fee)} before tax)` : ""}`);
});

export const reinstate = handle(async (req, res) => {
  await reinstateStay(req.orgId, objectId(req.params.id), req.user._id);
  await done(req, res, "update", "Brought the booking back");
});

// ── Check-out ───────────────────────────────────────────

export const postNightsNow = handle(async (req, res) => {
  const count = await postDueNights(req.orgId, objectId(req.params.id), req.user._id);
  await done(req, res, "update", count ? `Posted ${nightsText(count)} to the bill` : "Checked the nights on the bill");
});

export const getCheckOut = handle(async (req, res) => {
  const preview = await checkOutPreview(req.orgId, objectId(req.params.id));
  if (can(req.user, "guests", "read")) return ok(res, preview);
  ok(res, { ...preview, stay: veilStay(req.user, preview.stay), folios: [], unpostedNights: [], duePaise: 0, masterDuePaise: 0 });
});

export const doCheckOut = handle(async (req, res) => {
  const raw: unknown[] = Array.isArray(req.body.nextDestinations) ? req.body.nextDestinations.slice(0, 20) : [];
  const next = raw.map((item) => ({ guest: objectId(record(item).guest, "Guest"), text: text(record(item).text, 200) }));
  await checkOut(req.orgId, objectId(req.params.id), { addLateFee: req.body.addLateFee === true, next }, req.user._id);
  await done(req, res, "update", "Checked out");
});

// ── Guest page link ─────────────────────────────────────

export const guestLink = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const reset = req.body.reset === true;
  if (reset) {
    const { matchedCount } = await Stay.updateOne({ _id, org, status: { $ne: "holding" } }, { guestToken: crypto.randomBytes(32).toString("base64url") });
    if (!matchedCount) fail(404, "This stay was not found.");
  }
  if (req.body.send === true) {
    const [stay, hotel, settings] = await Promise.all([
      Stay.findOne({ _id, org, status: { $ne: "holding" } }).select("+guestToken").lean(),
      Org.findById(org, "name").lean(),
      hotelSettings(org),
    ]);
    if (!stay) return fail(404, "This stay was not found.");
    const url = settings.guestPage.enabled ? guestUrl(stay) : null;
    if (!url) return fail(409, "The guest page is not open for this stay.");
    const guest = await Guest.findOne({ _id: stay.guest, org }, "name phone").lean();
    if (!guest?.phone) return fail(422, "Add the guest's phone number first.");
    await sendMessage({ org, to: guest.phone, channel: "whatsapp", template: "guest_link", body: linkMessage(hotel?.name ?? "", guest.name, url) });
  }
  if (reset || req.body.send === true) return done(req, res, "update", req.body.send === true ? "Sent the guest page link" : "Made a new guest page link");
  ok(res, await stayDetail(org, _id, req.user));
});
