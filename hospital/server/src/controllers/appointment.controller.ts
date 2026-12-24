import crypto from "crypto";
import type { Request } from "express";
import type { FilterQuery, Types, UpdateQuery } from "mongoose";
import { APPOINTMENT_PRIORITIES, APPOINTMENT_STATUSES, QUEUE_MOVES, type AppointmentStatus, type QueueMove } from "../config/lists";
import { can } from "../middleware/auth";
import Appointment, { type IAppointment } from "../models/appointment.model";
import type { Lean } from "../models/clinicalParts";
import Consultation from "../models/consultation.model";
import { nextNumber } from "../models/counter.model";
import Doctor, { type IDoctor } from "../models/doctor.model";
import Org from "../models/org.model";
import Patient, { type IPatient } from "../models/patient.model";
import { addCharge, cancelCharge } from "../services/charge.service";
import { sendMessage } from "../services/notify.service";
import { matchingPatients } from "../services/patient.service";
import { appointmentRows, byQueue, followUpsDue, isPastSlot, leaveOn, queueBoard, queueTime, slotTimes, tokenLabel, visitFee } from "../services/queue.service";
import { canOpenPatient, ownListOnly, visitFilter } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { byUser, clockTime, isDuplicate, rangeOf, requestKeyOf } from "../utils/input";
import { logActivity } from "../utils/log";
import { addDays, dayRange, today } from "../utils/time";

type Visit = Lean<IAppointment>;

const OPEN: AppointmentStatus[] = ["booked", "waiting", "in_consult", "on_hold", "skipped"];
const SLOT_TAKEN = "This slot was just taken. Pick another.";
const STATUS_CHANGED = "This patient's status has changed. Refresh the queue.";
const FINISH_FIRST = "Finish or hold the current patient first.";

const activeKeyOf = (patient: Types.ObjectId, doctor: Types.ObjectId, date: string) => `${patient}:${doctor}:${date}`;
const slotKeyOf = (doctor: Types.ObjectId, date: string, slot: string) => `${doctor}:${date}:${slot}`;
const nextToken = (org: Types.ObjectId, doctor: Types.ObjectId, date: string) => nextNumber(org, `token:${doctor}:${date}`);

const answer = async (req: Request, visit: Visit) => (await appointmentRows(req, [visit]))[0];

/** Loads a visit. A doctor may only touch their own list, a nurse only patients in scope. */
async function findVisit(req: Request): Promise<Visit> {
  const visit = (await Appointment.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? fail(404, "This record was not found.");
  const own = await ownListOnly(req);
  const allowed = own ? visit.doctor.equals(own) : can(req.user, "appointments", "create") || (await canOpenPatient(req, visit.patient));
  if (!allowed) fail(403, "You do not have access to this patient.");
  return visit;
}

const findDoctor = async (org: Types.ObjectId, id: unknown) => (await Doctor.findOne({ _id: objectId(id, "Doctor"), org, active: true }).lean()) ?? fail(400, "Choose a doctor");

/** Sent only with the patient's consent and never waited for, so the desk is not held up. */
function tell(org: Types.ObjectId, patient: Pick<IPatient, "phone" | "messageConsent"> | null, template: string, body: (hospital: string) => string) {
  if (!patient?.messageConsent || !patient.phone) return;
  Org.findById(org)
    .select("name")
    .lean()
    .then((row) => row && sendMessage({ org, to: patient.phone, channel: "whatsapp", template, body: body(row.name) }))
    .catch((err) => console.error("[message] visit message failed:", err));
}

const dayText = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const trackLink = (visit: Pick<IAppointment, "trackCode">) => `${process.env.WEB_URL ?? ""}/t/${visit.trackCode}`;

const sendToken = (org: Types.ObjectId, patient: Lean<IPatient> | null, doctor: Lean<IDoctor>, visit: Visit) =>
  tell(org, patient, "visit_token", (hospital) => `${hospital}: your token for ${doctor.name} on ${dayText(visit.date)} is ${tokenLabel(doctor.tokenCode, visit.tokenNo)}. Follow the queue: ${trackLink(visit)}`);

const chargeVisit = (req: Request, visit: Visit, doctor: Lean<IDoctor>) =>
  visit.feePaise > 0 &&
  addCharge({
    org: req.orgId,
    patient: visit.patient,
    visit: visit._id,
    doctor: doctor._id,
    name: `Consultation, ${doctor.name}`,
    quantity: 1,
    unitPaise: visit.feePaise,
    date: visit.date,
    source: "opd",
    sourceId: visit._id,
    by: byUser(req),
  });

/** Stops unless the doctor has this slot, it is still ahead and inside the booking window. */
function checkSlot(doctor: Lean<IDoctor>, date: string, value: unknown): string {
  if (date < today()) fail(400, "Choose today or a later date");
  if (date > addDays(today(), 60)) fail(400, "Appointments open 60 days ahead");
  if (leaveOn(doctor, date)) fail(409, `${doctor.name} is on leave that day. Pick another date.`);
  if (!text(value)) fail(400, "Choose a slot");
  const slot = clockTime(value, "Slot");
  if (!slotTimes(doctor, date).includes(slot)) fail(400, "This doctor has no such slot on that day");
  if (isPastSlot(date, slot)) fail(400, "This slot has passed. Pick a later one.");
  return slot;
}

function bookingError(err: unknown, date: string): never {
  if (isDuplicate(err, "slotKey")) fail(409, SLOT_TAKEN);
  if (isDuplicate(err, "activeKey")) fail(409, `This patient already has a visit with this doctor ${date === today() ? "today" : "that day"}.`);
  throw err;
}

export const listAppointments = handle(async (req, res) => {
  const { orgId: org, query } = req;
  const { limit, skip } = page(req);
  const { from, to } = rangeOf(req);
  const filter: FilterQuery<IAppointment> = { org, date: { $gte: from, $lte: to } };
  if (query.doctor) filter.doctor = objectId(query.doctor, "Doctor");
  if (query.status) filter.status = oneOf(query.status, APPOINTMENT_STATUSES, "Status");
  const all: FilterQuery<IAppointment>[] = [await visitFilter(req)];
  if (query.q) all.push({ patient: { $in: await matchingPatients(org, query.q) } });
  filter.$and = all;
  const [rows, total] = await Promise.all([Appointment.find(filter).sort({ date: 1, slot: 1, tokenNo: 1, _id: 1 }).skip(skip).limit(limit).lean(), Appointment.countDocuments(filter)]);
  list(res, await appointmentRows(req, rows), total, req);
});

export const getAppointment = handle(async (req, res) => {
  ok(res, await answer(req, await findVisit(req)));
});

export const createAppointment = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const first = await Appointment.findOne({ org, requestKey }).lean();
  if (first) return ok(res, await answer(req, first));

  const [patient, doctor] = await Promise.all([Patient.findOne({ _id: objectId(body.patient, "Patient"), org }).lean(), findDoctor(org, body.doctor)]);
  if (!patient) return fail(404, "This record was not found.");
  const walkIn = body.walkIn === true;
  const date = body.date || !walkIn ? calendarDay(body.date) : today();
  if (walkIn && date !== today()) fail(400, "A walk-in token is only for today");
  if (walkIn && leaveOn(doctor, date)) fail(409, `${doctor.name} is on leave today.`);
  const slot = walkIn ? undefined : checkSlot(doctor, date, body.slot);
  const priority = body.priority ? oneOf(body.priority, APPOINTMENT_PRIORITIES, "Priority") : "normal";
  const open = await Appointment.findOne({ org, patient: patient._id, doctor: doctor._id, date, status: { $in: OPEN } }).lean();
  if (open?.requestKey === requestKey) return ok(res, await answer(req, open));
  if (open) bookingError({ code: 11000, keyPattern: { activeKey: 1 } }, date);

  const fee = await visitFee(org, doctor, patient._id, date);
  const now = new Date();
  const arrival = walkIn
    ? { status: "waiting" as const, tokenNo: await nextToken(org, doctor._id, date), arrivedAt: now, queueAt: queueTime({ date, priority, arrivedAt: now, graceMinutes: 0 }) }
    : { status: "booked" as const };
  let visit: Visit;
  try {
    visit = (
      await Appointment.create({
        org,
        patient: patient._id,
        doctor: doctor._id,
        date,
        slot,
        slotKey: slot && slotKeyOf(doctor._id, date, slot),
        activeKey: activeKeyOf(patient._id, doctor._id, date),
        walkIn,
        priority,
        reason: text(body.reason, 200),
        ...fee,
        ...arrival,
        trackCode: crypto.randomBytes(17).toString("base64url").slice(0, 22),
        by: byUser(req),
        requestKey,
      })
    ).toObject();
  } catch (err) {
    // The same form sent twice at once can also trip over the slot or the visit of its own first copy.
    const same = isDuplicate(err) ? await Appointment.findOne({ org, requestKey }).lean() : null;
    if (same) return ok(res, await answer(req, same));
    return bookingError(err, date);
  }
  if (walkIn) {
    await chargeVisit(req, visit, doctor);
    sendToken(org, patient, doctor, visit);
  } else tell(org, patient, "visit_booked", (hospital) => `${hospital}: your visit with ${doctor.name} is booked for ${dayText(date)} at ${slot}. Details: ${trackLink(visit)}`);
  await logActivity(req, {
    action: "create",
    entity: "appointment",
    entityId: visit._id,
    summary: walkIn ? `Gave token ${tokenLabel(doctor.tokenCode, visit.tokenNo)} to ${patient.uhid}` : `Booked ${patient.uhid} with ${doctor.name} on ${date} at ${slot}`,
  });
  ok(res, await answer(req, visit), 201);
});

export const updateAppointment = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const visit = await findVisit(req);
  if (!OPEN.includes(visit.status)) fail(409, "This visit is over and cannot be changed.");
  const set: Partial<IAppointment> = {};
  if ("reason" in body) set.reason = text(body.reason, 200);
  if ("priority" in body) {
    set.priority = oneOf(body.priority, APPOINTMENT_PRIORITIES, "Priority");
    if (visit.arrivedAt && set.priority !== visit.priority) {
      const { lateGraceMinutes } = await hospitalSettings(org);
      set.queueAt = queueTime({ ...visit, priority: set.priority, arrivedAt: visit.arrivedAt, graceMinutes: lateGraceMinutes });
    }
  }

  const doctorId = body.doctor ? objectId(body.doctor, "Doctor") : visit.doctor;
  const date = body.date ? calendarDay(body.date) : visit.date;
  const slotAsked = text(body.slot, 5) || visit.slot;
  const moving = !doctorId.equals(visit.doctor) || date !== visit.date || slotAsked !== visit.slot;
  if (moving) {
    if (visit.status !== "booked") fail(409, "Only a booked visit can be moved.");
    const own = await ownListOnly(req);
    if (own && !doctorId.equals(own)) fail(403, "You can only move visits on your own list.");
    const doctor = await findDoctor(org, doctorId);
    const slot = checkSlot(doctor, date, slotAsked);
    const clash = await Appointment.exists({ org, patient: visit.patient, doctor: doctorId, date, status: { $in: OPEN }, _id: { $ne: visit._id } });
    if (clash) bookingError({ code: 11000, keyPattern: { activeKey: 1 } }, date);
    Object.assign(set, { doctor: doctorId, date, slot, slotKey: slotKeyOf(doctorId, date, slot), activeKey: activeKeyOf(visit.patient, doctorId, date) }, await visitFee(org, doctor, visit.patient, date));
  }
  // One update, so when the new slot is taken the old one stays.
  const updated = await Appointment.findOneAndUpdate({ _id: visit._id, org, status: visit.status, slotKey: visit.slotKey ?? null }, { $set: set }, { new: true })
    .lean()
    .catch((err) => bookingError(err, date));
  if (!updated) return fail(409, STATUS_CHANGED);
  await logActivity(req, { action: "update", entity: "appointment", entityId: visit._id, summary: moving ? `Moved a visit from ${visit.date} ${visit.slot ?? ""} to ${date} ${updated.slot}` : `Changed a visit on ${visit.date}` });
  ok(res, await answer(req, updated));
});

const MOVES: Record<QueueMove, { from: AppointmentStatus[]; to: AppointmentStatus }> = {
  check_in: { from: ["booked"], to: "waiting" },
  call: { from: ["waiting"], to: "in_consult" },
  hold: { from: ["in_consult"], to: "on_hold" },
  resume: { from: ["on_hold"], to: "waiting" },
  skip: { from: ["waiting"], to: "skipped" },
  recall: { from: ["skipped"], to: "waiting" },
  cancel: { from: ["booked", "waiting", "skipped", "on_hold"], to: "cancelled" },
  no_show: { from: ["booked", "skipped"], to: "no_show" },
};
const DESK_MOVES: QueueMove[] = ["check_in", "cancel", "no_show"];
const TODAY_MOVES: QueueMove[] = ["check_in", "call", "resume", "recall"];

/** Changes the status only from an allowed one. Null means someone else was faster. */
const applyMove = (visit: Visit, move: QueueMove, update: UpdateQuery<IAppointment> = {}) =>
  Appointment.findOneAndUpdate({ _id: visit._id, org: visit.org, status: { $in: MOVES[move].from } }, { ...update, $set: { ...update.$set, status: MOVES[move].to } }, { new: true })
    .lean()
    .catch((err) => (move === "call" && isDuplicate(err) ? fail(409, FINISH_FIRST) : Promise.reject(err)));

const callIn = (visit: Visit) => applyMove(visit, "call", { $set: { startedAt: visit.startedAt ?? new Date() } });

export const moveAppointment = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const move = oneOf(body.move, QUEUE_MOVES, "Move");
  const visit = await findVisit(req);
  if (DESK_MOVES.includes(move) && (await ownListOnly(req))) fail(403, "Ask the front desk to do this.");
  if (TODAY_MOVES.includes(move) && visit.date !== today()) fail(409, "This is only possible on the day of the visit.");
  if (!MOVES[move].from.includes(visit.status)) fail(409, STATUS_CHANGED);

  let moved: Visit | null;
  if (move === "check_in") {
    const [doctor, patient, settings] = await Promise.all([Doctor.findOne({ _id: visit.doctor, org }).lean(), Patient.findOne({ _id: visit.patient, org }).lean(), hospitalSettings(org)]);
    if (!doctor) return fail(404, "This record was not found.");
    const arrivedAt = new Date();
    moved = await applyMove(visit, move, {
      $set: { tokenNo: await nextToken(org, visit.doctor, visit.date), arrivedAt, queueAt: queueTime({ ...visit, arrivedAt, graceMinutes: settings.lateGraceMinutes }) },
    });
    if (moved) {
      await chargeVisit(req, moved, doctor);
      sendToken(org, patient, doctor, moved);
    }
  } else if (move === "call") moved = await callIn(visit);
  else if (move === "recall") moved = await applyMove(visit, move, { $set: { queueAt: new Date() } });
  else if (move === "cancel" || move === "no_show") {
    const cancelReason = text(body.reason, 200);
    if (move === "cancel" && !cancelReason) fail(400, "Enter a reason");
    moved = await applyMove(visit, move, { $set: { cancelReason }, $unset: { slotKey: 1, activeKey: 1 } });
    if (moved?.tokenNo) await cancelCharge(org, "opd", visit._id, move === "cancel" ? "Visit cancelled" : "Patient did not come");
  } else moved = await applyMove(visit, move);

  if (!moved) return fail(409, STATUS_CHANGED);
  await logActivity(req, { action: move, entity: "appointment", entityId: visit._id, summary: `Queue: ${move.replace("_", " ")}, visit of ${visit.date}${moved.tokenNo ? `, token ${moved.tokenNo}` : ""}` });
  ok(res, await answer(req, moved));
});

export const callNext = handle(async (req, res) => {
  const { orgId: org } = req;
  const doctor = objectId(req.params.doctorId, "Doctor");
  const own = await ownListOnly(req);
  if (own && !own.equals(doctor)) fail(403, "You can only call your own patients.");
  const waiting = (await Appointment.find({ org, doctor, date: today(), status: "waiting" }).lean()).sort(byQueue);
  for (const visit of waiting.slice(0, 5)) {
    const called = await callIn(visit);
    if (!called) continue;
    await logActivity(req, { action: "call", entity: "appointment", entityId: visit._id, summary: `Queue: called token ${visit.tokenNo}` });
    return ok(res, await answer(req, called));
  }
  fail(409, "No one is waiting.");
});

export const getQueue = handle(async (req, res) => {
  const own = await ownListOnly(req);
  const doctor = own ?? (req.query.doctor ? objectId(req.query.doctor, "Doctor") : null);
  ok(res, await queueBoard(req, req.query.date ? calendarDay(req.query.date) : today(), doctor));
});

export const listFollowUps = handle(async (req, res) => {
  const { from, to } = rangeOf(req);
  ok(res, await followUpsDue(req, from, to));
});

export const remindFollowUp = handle(async (req, res) => {
  const { orgId: org } = req;
  const consultation = await Consultation.findOne({ _id: objectId(req.params.consultationId), org, status: "signed", followUpOn: { $exists: true } }).lean();
  if (!consultation) return fail(404, "This record was not found.");
  const [patient, doctor] = await Promise.all([Patient.findOne({ _id: consultation.patient, org }).lean(), Doctor.findOne({ _id: consultation.doctor, org }).lean()]);
  if (!patient || !doctor) return fail(404, "This record was not found.");
  if (!patient.messageConsent) fail(409, "This patient has not agreed to messages. Please call them.");
  const { start } = dayRange(today());
  const claimed = await Consultation.updateOne({ _id: consultation._id, org, $or: [{ remindedAt: { $exists: false } }, { remindedAt: { $lt: start } }] }, { $set: { remindedAt: new Date() } });
  if (!claimed.modifiedCount) fail(409, "A reminder was already sent today.");
  tell(org, patient, "follow_up", (hospital) => `${hospital}: your follow-up with ${doctor.name} is due on ${dayText(consultation.followUpOn!)}. Please call us to book a time.`);
  await logActivity(req, { action: "remind", entity: "patient", entityId: patient._id, summary: `Sent a follow-up reminder to ${patient.uhid}` });
  const [row] = await followUpsDue(req, consultation.followUpOn!, consultation.followUpOn!, consultation._id);
  ok(res, row);
});
