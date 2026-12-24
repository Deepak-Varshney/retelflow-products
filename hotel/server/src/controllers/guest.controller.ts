import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { GUEST_TAGS, ID_TYPES, VISIT_PURPOSES } from "../config/enums";
import Folio from "../models/folio.model";
import ForeignReport, { type IForeignReport } from "../models/foreignReport.model";
import Guest, { type IGuest } from "../models/guest.model";
import Reservation from "../models/reservation.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import { folioTotals, parseBillTo } from "../services/folio.service";
import { emailAddress, eraseIdentity, foreignViews, GENDERS, guestViews, keepIdentityUntil, notFound, saveIdentity } from "../services/guest.service";
import { stayInfo, userRefs } from "../services/lookup.service";
import { bookingMoney } from "../services/stay.service";
import { fail, handle, list, objectId, ok, oneOf, page, phoneNumber, rx, text } from "../utils/http";
import { shortDay } from "../utils/hotel";
import { logActivity } from "../utils/log";
import { encrypt, decrypt } from "../utils/secret";

type Oid = Types.ObjectId;
const guestId = (req: Request) => objectId(req.params.id, "Guest");
const one = async (req: Request, id: Oid) => (await guestViews(req.orgId, [id], req.user))[0] ?? fail(404, notFound);
const longDay = (day: string) => `${shortDay(day)} ${day.slice(0, 4)}`;

export const listGuests = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IGuest> = { org: req.orgId };
  if (req.query.tag) filter.tags = oneOf(req.query.tag, GUEST_TAGS, "Tag");
  const search = text(req.query.search, 80);
  if (search) {
    const digits = search.replace(/[\s()+-]/g, "");
    filter.$or = [{ name: rx(search) }, { company: rx(search) }, ...(/^\d{3,}$/.test(digits) ? [{ phone: rx(digits) }] : [])];
  }
  const [rows, total] = await Promise.all([Guest.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit).select("_id").lean(), Guest.countDocuments(filter)]);
  list(res, await guestViews(req.orgId, rows.map((r) => r._id), req.user), total, req);
});

/** Only the fields that were sent. */
function guestFields(body: Record<string, unknown>): Partial<IGuest> {
  const out: Partial<IGuest> = {};
  if ("name" in body) out.name = text(body.name, 120).replace(/\s+/g, " ") || fail(422, "Enter the guest's name.");
  if ("phone" in body) out.phone = phoneNumber(body.phone);
  if ("email" in body) out.email = emailAddress(body.email);
  if ("nationality" in body) out.nationality = text(body.nationality, 60) || "Indian";
  if ("gender" in body) out.gender = oneOf(text(body.gender, 10), GENDERS, "Gender");
  if ("address" in body) out.address = text(body.address, 300);
  if ("city" in body) out.city = text(body.city, 80);
  if ("stateName" in body) out.stateName = text(body.stateName, 60);
  if ("company" in body) out.company = text(body.company, 160);
  if ("gstin" in body) out.gstin = parseBillTo({ gstin: body.gstin }).gstin;
  if ("preferences" in body) out.preferences = text(body.preferences, 500);
  if ("notes" in body) out.notes = text(body.notes, 1000);
  if ("tags" in body) out.tags = [...new Set((Array.isArray(body.tags) ? body.tags : []).map((t) => oneOf(t, GUEST_TAGS, "Tag")))];
  return out;
}

export const addGuest = handle(async (req, res) => {
  const fields = guestFields(req.body);
  if (!fields.name) fail(422, "Enter the guest's name.");
  const guest = await Guest.create({ ...fields, org: req.orgId });
  await logActivity(req, { action: "create", entity: "guest", entityId: guest._id, summary: `Added guest ${guest.name}` });
  ok(res, await one(req, guest._id), 201);
});

export const editGuest = handle(async (req, res) => {
  const guest = await Guest.findOneAndUpdate({ org: req.orgId, _id: guestId(req) }, { $set: guestFields(req.body) }, { new: true, runValidators: true });
  if (!guest) return fail(404, notFound);
  await logActivity(req, { action: "update", entity: "guest", entityId: guest._id, summary: `Changed the details of ${guest.name}` });
  ok(res, await one(req, guest._id));
});

export const getGuest = handle(async (req, res) => {
  const org = req.orgId;
  const id = guestId(req);
  const [view, stays, types, booked] = await Promise.all([
    one(req, id),
    Stay.find({ org, guest: id, status: { $ne: "holding" } }).sort({ checkIn: -1 }).select("reservation type checkIn checkOut status").limit(100).lean(),
    RoomType.find({ org }).select("name").lean(),
    Reservation.distinct("_id", { org, guest: id }),
  ]);
  const own = new Set(stays.map((s) => String(s._id)));
  const [info, money, masters] = await Promise.all([
    stayInfo(org, stays.map((s) => s._id)),
    bookingMoney(org, [...new Map(stays.map((s) => [String(s.reservation), s.reservation])).values()]),
    Folio.find({ org, reservation: { $in: booked }, type: "master" }).select("_id").lean(),
  ]);
  const totals = await folioTotals(org, [...money.filter((m) => own.has(String(m.folio.stay))).map((m) => m.folio._id), ...masters.map((m) => m._id)]);
  const typeName = new Map(types.map((t) => [String(t._id), t.name]));
  const history = stays.map((s) => ({
    _id: s._id,
    reservationNumber: info.get(String(s._id))?.reservationNumber ?? "",
    roomNumber: info.get(String(s._id))?.roomNumber ?? "",
    typeName: typeName.get(String(s.type)) ?? "",
    checkIn: s.checkIn,
    checkOut: s.checkOut,
    status: s.status,
    totalPaise: money.filter((m) => m.folio.stay?.equals(s._id)).reduce((sum, m) => sum + m.totalPaise, 0),
  }));
  ok(res, { ...view, spentPaise: [...totals.values()].reduce((sum, t) => sum + t.totalPaise, 0), history });
});

// ── ID records. Numbers are never put in the activity log. ──

export const getIdentity = handle(async (req, res) => {
  const guest = await Guest.findOne({ org: req.orgId, _id: guestId(req) }).select("+identity.enc").lean();
  if (!guest) return fail(404, notFound);
  const { identity } = guest;
  if (!identity) return fail(404, "No ID is saved for this guest.");
  const users = await userRefs(req.orgId, [identity.verifiedBy]);
  await logActivity(req, { action: "read", entity: "identity", entityId: guest._id, summary: `Viewed the ID of ${guest.name}` });
  res.set("Cache-Control", "no-store");
  ok(res, {
    type: identity.type,
    number: decrypt(identity.enc) || `XXXX ${identity.last4}`,
    last4: identity.last4,
    expiry: identity.expiry ?? null,
    country: identity.country,
    verifiedAt: identity.verifiedAt ?? null,
    verifiedBy: users.get(String(identity.verifiedBy)) ?? null,
  });
});

export const putIdentity = handle(async (req, res) => {
  const id = guestId(req);
  await saveIdentity(
    req.orgId,
    id,
    { type: oneOf(req.body.type, ID_TYPES, "ID type"), number: text(req.body.number, 40), expiry: text(req.body.expiry, 10), country: text(req.body.country, 60) },
    req.user._id,
  );
  const guest = await one(req, id);
  await logActivity(req, { action: "create", entity: "identity", entityId: id, summary: `Saved the ID of ${guest.name}` });
  ok(res, guest);
});

export const deleteIdentity = handle(async (req, res) => {
  const id = guestId(req);
  const guest = await one(req, id);
  const until = await keepIdentityUntil(req.orgId, id);
  if (until) fail(409, `Keep this record until ${longDay(until)}.`);
  await eraseIdentity(req.orgId, [id]);
  await logActivity(req, { action: "delete", entity: "identity", entityId: id, summary: `Erased the ID of ${guest.name}` });
  ok(res, { ...guest, identity: null });
});

// ── Foreigner reports ───────────────────────────────────

const STATES = ["arrival", "departure", "filed"] as const;

export const listForeign = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const state = req.query.state ? oneOf(req.query.state, STATES, "Tab") : null;
  const filter: FilterQuery<IForeignReport> = { org: req.orgId };
  if (state === "arrival") filter.arrivalFiledAt = null;
  if (state === "departure") Object.assign(filter, { departedAt: { $ne: null }, departureFiledAt: null });
  if (state === "filed") Object.assign(filter, { arrivalFiledAt: { $ne: null }, $or: [{ departedAt: null }, { departureFiledAt: { $ne: null } }] });
  const sort: Record<string, 1 | -1> = state === "arrival" ? { arrivalDueAt: 1 } : state === "departure" ? { departureDueAt: 1 } : { arrivedAt: -1 };
  const [rows, total] = await Promise.all([ForeignReport.find(filter).sort(sort).skip(skip).limit(limit).lean(), ForeignReport.countDocuments(filter)]);
  list(res, await foreignViews(req.orgId, rows), total, req);
});

const REPORT_TEXT = { visaType: 60, arrivedFrom: 120, previousStay: 200, nextDestination: 200, remarks: 500 } as const;

export const editForeign = handle(async (req, res) => {
  const { body } = req;
  const report = await ForeignReport.findOne({ org: req.orgId, _id: objectId(req.params.id, "Report") });
  if (!report) return fail(404, "This report was not found.");
  const set: Partial<IForeignReport> = {};
  for (const [key, max] of Object.entries(REPORT_TEXT) as [keyof typeof REPORT_TEXT, number][]) if (key in body) set[key] = text(body[key], max);
  if ("contactPhone" in body) set.contactPhone = phoneNumber(body.contactPhone);
  if ("contactEmail" in body) set.contactEmail = emailAddress(body.contactEmail);
  if ("purpose" in body) set.purpose = oneOf(body.purpose, VISIT_PURPOSES, "Purpose of visit");
  if ("oci" in body) set.oci = body.oci === true;
  if ("visaNumber" in body) {
    const visa = text(body.visaNumber, 40).toUpperCase();
    if (!visa && !(set.oci ?? report.oci)) fail(422, "Enter the visa number.");
    set.visaNumberEnc = visa ? encrypt(visa) : "";
  }
  let summary = "Changed a foreigner report";
  if ("arrivalReference" in body) {
    set.arrivalReference = text(body.arrivalReference, 80) || fail(422, "Enter the reference number from the portal.");
    set.arrivalFiledAt = report.arrivalFiledAt ?? new Date();
    summary = "Marked a foreigner arrival report as filed";
  }
  if (body.departureFiled === true) {
    if (!report.departedAt) fail(409, "This guest has not checked out yet.");
    set.departureFiledAt = report.departureFiledAt ?? new Date();
    summary = "Marked a foreigner departure report as filed";
  }
  const saved = await ForeignReport.findOneAndUpdate({ org: req.orgId, _id: report._id }, { $set: set }, { new: true, runValidators: true }).lean();
  await logActivity(req, { action: "update", entity: "foreign_report", entityId: report._id, summary });
  ok(res, (await foreignViews(req.orgId, [saved!]))[0]);
});
