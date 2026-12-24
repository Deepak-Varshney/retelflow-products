import type { Request } from "express";
import type { Types } from "mongoose";
import { can } from "../middleware/auth";
import Appointment, { type IAppointment } from "../models/appointment.model";
import type { Lean } from "../models/clinicalParts";
import Consultation, { type IConsultation } from "../models/consultation.model";
import { nextNumber } from "../models/counter.model";
import Doctor from "../models/doctor.model";
import LabOrder from "../models/labOrder.model";
import Patient from "../models/patient.model";
import RxTemplate, { type IRxTemplate } from "../models/rxTemplate.model";
import Vitals from "../models/vitals.model";
import { consultationViews, templateView, vitalsView } from "../services/clinical.service";
import { labOrderViews } from "../services/lab.service";
import { patientView } from "../services/patient.service";
import { appointmentRows } from "../services/queue.service";
import { allergyWarnings, assertCompleteItems, clearAllergies, readRxItems } from "../services/rx.service";
import { assertPatientAccess, linkedDoctor, logAccess } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { calendarDay, fail, handle, objectId, ok, text } from "../utils/http";
import { asList, asObject, byUser, CHANGED_ELSEWHERE, isDuplicate, required, textList, versionOf, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

const SIGNED = "This prescription is signed. Add an addendum instead.";

async function ownDoctor(req: Request): Promise<Types.ObjectId> {
  return (await linkedDoctor(req)) ?? fail(403, "Your login is not linked to a doctor profile. Ask your admin.");
}

/** Loads a consultation the signed-in doctor wrote. */
async function findOwn(req: Request): Promise<Lean<IConsultation>> {
  const doctor = await ownDoctor(req);
  const row = (await Consultation.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? fail(404, "This record was not found.");
  if (!row.doctor.equals(doctor)) fail(403, "You do not have access to this patient.");
  return row;
}

const answer = async (req: Request, row: Lean<IConsultation>) => (await consultationViews(req, [row]))[0];

/** The visit's draft, made on first opening. */
async function draftFor(visit: Lean<IAppointment>, patientName: string) {
  const { org, _id: appointment } = visit;
  const found = await Consultation.findOne({ org, appointment }).lean();
  if (found) return found;
  if (visit.status === "booked") fail(409, "This patient has not checked in yet.");
  if (visit.status === "cancelled" || visit.status === "no_show") fail(409, "This visit was cancelled.");
  try {
    return (await Consultation.create({ org, appointment, patient: visit.patient, patientName, doctor: visit.doctor, date: visit.date })).toObject();
  } catch (err) {
    const same = isDuplicate(err) ? await Consultation.findOne({ org, appointment }).lean() : null;
    if (!same) throw err;
    return same;
  }
}

export const openConsult = handle(async (req, res) => {
  const { orgId: org } = req;
  if (!can(req.user, "clinical", "read")) fail(403, "You do not have access to this");
  const doctor = await ownDoctor(req);
  const visit = (await Appointment.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  if (!visit.doctor.equals(doctor)) fail(403, "You do not have access to this patient.");
  const patient = await assertPatientAccess(req, visit.patient, "consultation");
  const draft = await draftFor(visit, patient.name);
  const [rows, past, vitals, orders] = await Promise.all([
    appointmentRows(req, [visit]),
    Consultation.find({ org, patient: patient._id, status: "signed", _id: { $ne: draft._id } }).sort({ signedAt: -1 }).limit(5).lean(),
    Vitals.findOne({ org, appointment: visit._id, voided: { $exists: false } }).sort({ at: -1 }).lean(),
    LabOrder.find({ org, appointment: visit._id, status: { $ne: "cancelled" } }).sort({ createdAt: -1 }).lean(),
  ]);
  const [[consultation, ...earlier], labOrders] = await Promise.all([consultationViews(req, [draft, ...past]), labOrderViews(req, orders)]);
  ok(res, { appointment: rows[0], patient: patientView(req, patient), consultation, vitals: vitals ? vitalsView(vitals) : null, labOrders, past: earlier });
});

const TEXTS = { complaint: 2000, history: 4000, examination: 4000, advice: 2000, privateNote: 2000 } as const;

export const saveConsultation = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const version = versionOf(body.version);
  const row = await findOwn(req);
  if (row.status === "signed") fail(409, SIGNED);
  const set: Partial<IConsultation> = {};
  for (const key of Object.keys(TEXTS) as (keyof typeof TEXTS)[]) if (key in body) set[key] = text(body[key], TEXTS[key]);
  if ("diagnoses" in body) set.diagnoses = textList(body.diagnoses, 20, 200, "Diagnosis");
  if ("items" in body) set.items = await readRxItems(org, body.items);
  const clearFollowUp = "followUpOn" in body && !body.followUpOn;
  if (body.followUpOn) {
    set.followUpOn = calendarDay(body.followUpOn, "Follow-up date");
    if (set.followUpOn <= row.date) fail(400, "The follow-up must be after the visit");
  }
  const saved = await Consultation.findOneAndUpdate(
    { _id: row._id, org, version, status: "draft" },
    { $set: set, $inc: { version: 1 }, ...(clearFollowUp ? { $unset: { followUpOn: 1 } } : {}) },
    { new: true },
  ).lean();
  if (!saved) return fail(409, (await Consultation.exists({ _id: row._id, org, status: "signed" })) ? SIGNED : CHANGED_ELSEWHERE);
  ok(res, await answer(req, saved));
});

/** Closes the visit of a signed note. Safe to repeat. */
const finishVisit = (row: Lean<IConsultation>) =>
  Appointment.updateOne(
    // A visit left over from an earlier day may still be waiting or skipped.
    { _id: row.appointment, org: row.org, status: { $in: row.date === today() ? ["in_consult", "on_hold"] : ["in_consult", "on_hold", "waiting", "skipped"] } },
    { $set: { status: "done", doneAt: new Date() }, $unset: { activeKey: 1 } },
  );

export const signConsultation = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const row = await findOwn(req);
  if (row.status === "signed") {
    await finishVisit(row);
    return ok(res, await answer(req, row));
  }
  const version = versionOf(body.version);
  if (version !== row.version) fail(409, CHANGED_ELSEWHERE);
  if (!row.complaint && !row.diagnoses.length) fail(400, "Write a complaint or a diagnosis before signing.");
  assertCompleteItems(row.items);
  const [visit, patient, doctor] = await Promise.all([
    Appointment.findOne({ _id: row.appointment, org }).select("status").lean(),
    Patient.findOne({ _id: row.patient, org }).lean(),
    Doctor.findOne({ _id: row.doctor, org }).lean(),
  ]);
  if (!visit || !patient || !doctor) return fail(404, "This record was not found.");
  if (visit.status === "cancelled" || visit.status === "no_show") fail(409, "This visit was cancelled.");
  if (row.date === today() && visit.status !== "in_consult" && visit.status !== "on_hold") fail(409, "Call this patient before signing.");
  const allergyAck = await clearAllergies(org, patient, row.items, body.allergyAck);

  const rxNo = `RX-${String(await nextNumber(org, "rx")).padStart(6, "0")}`;
  const { name, qualification, department, regNo, regCouncil } = doctor;
  const signed = await Consultation.findOneAndUpdate(
    { _id: row._id, org, version, status: "draft" },
    {
      $set: { status: "signed", rxNo, signedAt: new Date(), patientName: patient.name, doctorSnapshot: { name, qualification, department, regNo, regCouncil }, ...(allergyAck ? { allergyAck } : {}) },
      $inc: { version: 1 },
    },
    { new: true },
  ).lean();
  if (!signed) {
    const now = await Consultation.findOne({ _id: row._id, org, status: "signed" }).lean();
    if (!now) return fail(409, CHANGED_ELSEWHERE);
    await finishVisit(now);
    return ok(res, await answer(req, now));
  }
  await finishVisit(signed);
  await logActivity(req, { action: "sign", entity: "consultation", entityId: row._id, summary: `Signed ${rxNo}${allergyAck ? " with an allergy reason" : ""}` });
  ok(res, await answer(req, signed));
});

export const addConsultationAddendum = handle(async (req, res) => {
  const row = await findOwn(req);
  const note = required(req.body.text, "Write the addendum", 2000);
  const updated = await Consultation.findOneAndUpdate(
    { _id: row._id, org: req.orgId, status: "signed" },
    { $push: { addenda: { text: note, by: byUser(req), at: new Date() } } },
    { new: true },
  ).lean();
  if (!updated) return fail(409, "Sign the prescription first.");
  await logActivity(req, { action: "update", entity: "consultation", entityId: row._id, summary: `Added an addendum to ${row.rxNo}` });
  ok(res, await answer(req, updated));
});

export const printConsultation = handle(async (req, res) => {
  const { orgId: org } = req;
  const row = (await Consultation.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  await assertPatientAccess(req, row.patient);
  if (row.status !== "signed") fail(409, "This prescription is not signed yet.");
  await logAccess(req, row.patient, "print");
  const [consultation, vitals, orders, settings] = await Promise.all([
    answer(req, row),
    can(req.user, "clinical", "read") ? Vitals.findOne({ org, appointment: row.appointment, voided: { $exists: false } }).sort({ at: -1 }).lean() : null,
    can(req.user, "lab-orders", "read") ? LabOrder.find({ org, appointment: row.appointment, status: { $ne: "cancelled" } }).select("tests.name").lean() : [],
    hospitalSettings(org),
  ]);
  ok(res, {
    consultation: { ...consultation, privateNote: "" },
    vitals: vitals ? vitalsView(vitals) : null,
    labTests: [...new Set(orders.flatMap((order) => order.tests.map((test) => test.name)))],
    settings,
  });
});

export const checkAllergies = handle(async (req, res) => {
  if (!can(req.user, "consultations", "create") && !can(req.user, "medication-orders", "create")) fail(403, "You do not have access to this");
  const patient = await assertPatientAccess(req, req.body.patient);
  const items = asList(req.body.items, 40, "Medicines")
    .map(asObject)
    .map((row) => ({ medicine: row.medicine ? objectId(row.medicine, "Medicine") : null, name: text(row.name, 150) }));
  ok(res, { allergyStatus: patient.allergyStatus, warnings: await allergyWarnings(req.orgId, patient, items) });
});

/* Templates: a doctor sees and changes only their own. */

async function readTemplate(req: Request, body: Body): Promise<Partial<IRxTemplate>> {
  const template: Partial<IRxTemplate> = {};
  if ("name" in body) template.name = required(body.name, "Name the template", 80);
  if ("diagnoses" in body) template.diagnoses = textList(body.diagnoses, 20, 200, "Diagnosis");
  if ("items" in body) template.items = await readRxItems(req.orgId, body.items);
  if ("advice" in body) template.advice = text(body.advice, 2000);
  return template;
}

function templateError(err: unknown): never {
  if (isDuplicate(err)) fail(409, "You already have a template with this name.");
  throw err;
}

export const listTemplates = handle(async (req, res) => {
  // The owner can open this page without being a doctor; they simply have none.
  const doctor = await linkedDoctor(req);
  ok(res, doctor ? (await RxTemplate.find({ org: req.orgId, doctor }).sort({ name: 1 }).limit(200).lean()).map(templateView) : []);
});

export const createTemplate = handle(async (req, res) => {
  const doctor = await ownDoctor(req);
  const values = await readTemplate(req, { ...req.body, name: req.body.name });
  const template = await RxTemplate.create({ ...values, org: req.orgId, doctor }).catch(templateError);
  await logActivity(req, { action: "create", entity: "rx-template", entityId: template._id, summary: "Added a prescription template" });
  ok(res, templateView(template.toObject()), 201);
});

export const updateTemplate = handle(async (req, res) => {
  const doctor = await ownDoctor(req);
  const $set = await readTemplate(req, req.body);
  const template = await RxTemplate.findOneAndUpdate({ _id: objectId(req.params.id), org: req.orgId, doctor }, { $set }, { new: true })
    .lean()
    .catch(templateError);
  if (!template) return fail(404, "This record was not found.");
  await logActivity(req, { action: "update", entity: "rx-template", entityId: template._id, summary: "Changed a prescription template" });
  ok(res, templateView(template));
});

export const deleteTemplate = handle(async (req, res) => {
  const doctor = await ownDoctor(req);
  const template = await RxTemplate.findOneAndDelete({ _id: objectId(req.params.id), org: req.orgId, doctor }).lean();
  if (!template) return fail(404, "This record was not found.");
  await logActivity(req, { action: "delete", entity: "rx-template", entityId: template._id, summary: "Deleted a prescription template" });
  ok(res, { _id: String(template._id) });
});
