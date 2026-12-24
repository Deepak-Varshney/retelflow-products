import type { Request } from "express";
import type { FilterQuery } from "mongoose";
import { DOSE_STATUSES, ROUTES } from "../config/lists";
import { can } from "../middleware/auth";
import Admission, { type IAdmission } from "../models/admission.model";
import type { Lean } from "../models/clinicalParts";
import DischargeSummary from "../models/dischargeSummary.model";
import Dose from "../models/dose.model";
import LabOrder from "../models/labOrder.model";
import MedicationOrder, { type IMedicationOrder } from "../models/medicationOrder.model";
import Patient from "../models/patient.model";
import ProgressNote from "../models/progressNote.model";
import Vitals from "../models/vitals.model";
import Ward from "../models/ward.model";
import { admissionView, doseSlots, isScheduled, roundCards } from "../services/admission.service";
import { doseView, noteView, orderView, summaryView, vitalsView } from "../services/clinical.service";
import { labOrderViews } from "../services/lab.service";
import { patientView } from "../services/patient.service";
import { assertMedicines, clearAllergies } from "../services/rx.service";
import { assertPatientAccess, assertTreatingDoctor, isLimited, linkedDoctor } from "../services/scope.service";
import { calendarDay, fail, handle, objectId, ok, oneOf, text } from "../utils/http";
import { asList, byUser, clockTime, isDuplicate, requestKeyOf, required } from "../utils/input";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";
import { findAdmission } from "./admission.controller";

const LEFT = "This patient has been discharged.";
const stillIn = (admission: Pick<IAdmission, "status">) => {
  if (admission.status === "discharged") fail(409, LEFT);
};

export const bedside = handle(async (req, res) => {
  const { orgId: org, user } = req;
  const date = req.query.date ? calendarDay(req.query.date) : today();
  const admission = await findAdmission(req);
  const patient = await assertPatientAccess(req, admission.patient, "admission");
  const of = { org, admission: admission._id };
  const since = { $gte: new Date((admission.dischargedAt ?? new Date()).getTime() - 72 * 3_600_000) };
  const mayRead = (resource: string) => can(user, resource, "read");
  const [stay, vitals, latest, orders, doses, notes, labs, summary] = await Promise.all([
    admissionView(req, admission),
    Vitals.find({ ...of, at: since }).sort({ at: -1 }).lean(),
    Vitals.findOne({ ...of, voided: { $exists: false } }).sort({ at: -1 }).lean(),
    mayRead("medication-orders") ? MedicationOrder.find(of).sort({ status: 1, orderedAt: -1 }).lean() : [],
    mayRead("doses") ? Dose.find({ ...of, date }).lean() : [],
    mayRead("notes") ? ProgressNote.find({ ...of, createdAt: since }).sort({ createdAt: -1 }).lean() : [],
    mayRead("lab-orders") ? LabOrder.find(of).sort({ createdAt: -1 }).limit(100).lean() : [],
    mayRead("discharge") ? DischargeSummary.findOne(of).lean() : null,
  ]);
  ok(res, {
    admission: stay,
    patient: patientView(req, patient),
    latestVitals: latest ? vitalsView(latest) : null,
    vitals: vitals.map(vitalsView),
    orders: orders.map(orderView),
    slots: doseSlots(orders, date, doses),
    notes: notes.map(noteView),
    labOrders: await labOrderViews(req, labs),
    discharge: summary ? summaryView(summary) : null,
  });
});

/** A doctor sees their own patients. Nurses see every ward, or only theirs with `mine`. */
export const rounds = handle(async (req, res) => {
  const { orgId: org, query } = req;
  const mine = query.mine === "true" || query.mine === "1";
  const doctor = await linkedDoctor(req);
  const filter: FilterQuery<IAdmission> = { org, status: { $ne: "discharged" } };
  if (query.ward) filter.ward = objectId(query.ward, "Ward");
  if (doctor && (mine || isLimited(req))) filter.$or = [{ doctor }, { coDoctors: doctor }];
  else if (mine && !query.ward) filter.ward = { $in: await Ward.distinct("_id", { org, nurses: req.user._id }) };
  const rows = await Admission.find(filter).limit(500).lean();
  const place = (a: Lean<IAdmission>) => `${a.stays[a.stays.length - 1].wardName} ${a.stays[a.stays.length - 1].bedLabel}`;
  rows.sort((a, b) => place(a).localeCompare(place(b), "en", { numeric: true }));
  ok(res, await roundCards(req, rows));
});

/* Notes: final on save, corrected only by an addendum. */

export const addNote = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const admission = await findAdmission(req);
  await assertPatientAccess(req, admission.patient);
  const first = await ProgressNote.findOne({ org, requestKey, admission: admission._id }).lean();
  if (first) return ok(res, noteView(first));
  stillIn(admission);
  const kind = (await linkedDoctor(req)) ? "doctor" : "nurse";
  try {
    const note = await ProgressNote.create({ org, admission: admission._id, patient: admission.patient, kind, text: required(body.text, "Write the note", 4000), by: byUser(req), requestKey });
    await logActivity(req, { action: "create", entity: "note", entityId: note._id, summary: `Added a ${kind} note to ${admission.ipdNo}` });
    ok(res, noteView(note.toObject()), 201);
  } catch (err) {
    const same = isDuplicate(err, "requestKey") ? await ProgressNote.findOne({ org, requestKey }).lean() : null;
    if (!same) throw err;
    ok(res, noteView(same));
  }
});

export const addNoteAddendum = handle(async (req, res) => {
  const { orgId: org } = req;
  const note = (await ProgressNote.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  await assertPatientAccess(req, note.patient);
  const addendum = { text: required(req.body.text, "Write the addendum", 2000), by: byUser(req), at: new Date() };
  const updated = await ProgressNote.findOneAndUpdate({ _id: note._id, org }, { $push: { addenda: addendum } }, { new: true }).lean();
  await logActivity(req, { action: "update", entity: "note", entityId: note._id, summary: "Added an addendum to a note" });
  ok(res, noteView(updated!));
});

/* Medicine orders: never edited, only stopped and written again. */

export const listOrders = handle(async (req, res) => {
  const admission = await findAdmission(req);
  await assertPatientAccess(req, admission.patient);
  const orders = await MedicationOrder.find({ org: req.orgId, admission: admission._id, status: "active" }).sort({ orderedAt: 1 }).lean();
  ok(res, orders.map(orderView));
});

export const createOrder = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const admission = await findAdmission(req);
  await assertTreatingDoctor(req, admission);
  const first = await MedicationOrder.findOne({ org, requestKey, admission: admission._id }).lean();
  if (first) return ok(res, orderView(first));
  stillIn(admission);

  const asNeeded = body.asNeeded === true;
  const times = asNeeded ? [] : [...new Set(asList(body.times, 24, "Times").map((time) => clockTime(time)))].sort();
  if (!asNeeded && !times.length) fail(400, "Choose at least one time, or mark it as needed");
  const startOn = body.startOn ? calendarDay(body.startOn, "Start date") : today();
  if (startOn < today()) fail(400, "The start date cannot be in the past");
  const endOn = body.endOn ? calendarDay(body.endOn, "End date") : undefined;
  if (endOn && endOn < startOn) fail(400, "The end date must be after the start date");
  const line = { medicine: body.medicine ? objectId(body.medicine, "Medicine") : null, name: required(body.name, "Enter the medicine", 150) };
  const values = { ...line, dose: required(body.dose, "Enter the dose", 80), route: oneOf(body.route, ROUTES, "Route"), times, asNeeded, startOn, endOn, instructions: text(body.instructions, 300) };
  await assertMedicines(org, [line]);
  const patient = (await Patient.findOne({ _id: admission.patient, org }).select("allergyStatus allergies").lean()) ?? fail(404, "This record was not found.");
  const allergyAck = await clearAllergies(org, patient, [line], body.allergyAck);
  try {
    const order = await MedicationOrder.create({ ...values, org, admission: admission._id, patient: admission.patient, orderedBy: byUser(req), orderedAt: new Date(), allergyAck, requestKey });
    await logActivity(req, { action: "create", entity: "medication-order", entityId: order._id, summary: `Ordered a medicine for ${admission.ipdNo}${allergyAck ? " with an allergy reason" : ""}` });
    ok(res, orderView(order.toObject()), 201);
  } catch (err) {
    const same = isDuplicate(err, "requestKey") ? await MedicationOrder.findOne({ org, requestKey }).lean() : null;
    if (!same) throw err;
    ok(res, orderView(same));
  }
});

const findOrder = async (req: Request): Promise<Lean<IMedicationOrder>> =>
  (await MedicationOrder.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? fail(404, "This record was not found.");

export const stopOrder = handle(async (req, res) => {
  const { orgId: org } = req;
  const reason = required(req.body.reason, "Enter a reason", 300);
  const order = await findOrder(req);
  const admission = (await Admission.findOne({ _id: order.admission, org }).select("doctor coDoctors ipdNo").lean()) ?? fail(404, "This record was not found.");
  await assertTreatingDoctor(req, admission);
  const stopped = await MedicationOrder.findOneAndUpdate({ _id: order._id, org, status: "active" }, { $set: { status: "stopped", stopped: { reason, by: byUser(req), at: new Date() } } }, { new: true }).lean();
  if (!stopped) return fail(409, "This order was already stopped.");
  await logActivity(req, { action: "stop", entity: "medication-order", entityId: order._id, summary: `Stopped a medicine for ${admission.ipdNo}` });
  ok(res, orderView(stopped));
});

/* Doses: one record per slot, guarded by the unique slotKey. */

function readGivenAt(value: unknown) {
  const at = value ? new Date(text(value, 40)) : new Date();
  if (Number.isNaN(at.getTime())) fail(400, "Time given is not valid");
  // Device clocks run a little fast, so a minute or two ahead counts as now.
  const ahead = at.getTime() - Date.now();
  if (ahead > 120_000) fail(400, "The time given cannot be in the future");
  if (ahead < -86_400_000) fail(400, "The time given cannot be more than 24 hours ago");
  return ahead > 0 ? new Date() : at;
}

export const recordDose = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const order = await findOrder(req);
  await assertPatientAccess(req, order.patient);
  const requestKey = body.requestKey || order.asNeeded ? requestKeyOf(body.requestKey) : undefined;
  const status = oneOf(body.status, DOSE_STATUSES, "Status");
  const note = text(body.note, 300);
  if (status !== "given" && !note) fail(400, "Enter a note for a dose that was not given");
  const givenAt = readGivenAt(body.givenAt);
  const date = calendarDay(body.date);
  if (date > today()) fail(400, "A dose cannot be recorded for a later day");

  const time = order.asNeeded ? undefined : clockTime(body.time);
  const slotKey = time ? `${order._id}:${date}:${time}` : `${order._id}:${requestKey}`;
  const existing = await Dose.findOne({ org, slotKey }).lean();
  if (!existing) {
    if (time && !isScheduled(order, date, time)) fail(400, "This medicine is not due at this time. Refresh the list.");
    // A slot from before the stop can still be closed as held, refused or missed, or as given at a time before it.
    if (order.stopped && (!time || (status === "given" && givenAt > order.stopped.at))) fail(409, "This medicine was stopped.");
    if (!time && (date < order.startOn || (order.endOn && date > order.endOn))) fail(400, "This medicine is not ordered for this day.");
    const admission = (await Admission.findOne({ _id: order.admission, org }).select("status ipdNo").lean()) ?? fail(404, "This record was not found.");
    stillIn(admission);
    try {
      const dose = await Dose.create({ org, order: order._id, admission: order.admission, patient: order.patient, date, time, slotKey, status, givenAt, by: byUser(req), note, requestKey });
      await logActivity(req, { action: "create", entity: "dose", entityId: dose._id, summary: `Recorded a dose for ${admission.ipdNo}` });
      return ok(res, doseView(dose.toObject()), 201);
    } catch (err) {
      if (!isDuplicate(err, "slotKey")) throw err;
    }
  }
  const taken = existing ?? (await Dose.findOne({ org, slotKey }).lean());
  if (taken && requestKey && taken.requestKey === requestKey) return ok(res, doseView(taken));
  fail(409, `This dose is already recorded by ${taken?.by.name ?? "someone else"}.`);
});

export const voidDose = handle(async (req, res) => {
  const { orgId: org, user } = req;
  const reason = required(req.body.reason, "Enter a reason", 300);
  const dose = (await Dose.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  await assertPatientAccess(req, dose.patient);
  if (!dose.by._id.equals(user._id) || Date.now() - dose.createdAt.getTime() > 86_400_000) fail(403, "Only the person who recorded this dose can take it back, within 24 hours.");
  const updated = await Dose.findOneAndUpdate({ _id: dose._id, org, voided: { $exists: false } }, { $set: { voided: { reason, by: byUser(req), at: new Date() } }, $unset: { slotKey: 1 } }, { new: true }).lean();
  if (!updated) return fail(409, "This was already taken back.");
  await logActivity(req, { action: "void", entity: "dose", entityId: dose._id, summary: "Took back a dose record" });
  ok(res, doseView(updated));
});
