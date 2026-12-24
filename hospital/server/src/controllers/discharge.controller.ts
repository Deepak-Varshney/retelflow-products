import type { Request } from "express";
import type { Types } from "mongoose";
import { DISCHARGE_TYPES } from "../config/lists";
import { can } from "../middleware/auth";
import Admission, { type IAdmission } from "../models/admission.model";
import type { Lean } from "../models/clinicalParts";
import DischargeSummary, { type IDischargeSummary } from "../models/dischargeSummary.model";
import Doctor from "../models/doctor.model";
import Patient from "../models/patient.model";
import { admissionView } from "../services/admission.service";
import { summaryView } from "../services/clinical.service";
import { patientView } from "../services/patient.service";
import { assertCompleteItems, clearAllergies, readRxItems } from "../services/rx.service";
import { assertPatientAccess, assertTreatingDoctor, linkedDoctor, logAccess, treats } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { calendarDay, fail, handle, ok, oneOf, text } from "../utils/http";
import { byUser, CHANGED_ELSEWHERE, isDuplicate, required, versionOf } from "../utils/input";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";
import { findAdmission } from "./admission.controller";

const SIGNED = "This summary is signed. Add an addendum instead.";
const NONE_YET = "The doctor has not started the discharge summary.";

const summaryOf = (org: Types.ObjectId, admission: Types.ObjectId) => DischargeSummary.findOne({ org, admission }).lean();

/** The admission and its summary, for the doctors who treat the patient. */
async function findForWriting(req: Request) {
  const admission = await findAdmission(req);
  const doctor = await assertTreatingDoctor(req, admission);
  const summary = (await summaryOf(req.orgId, admission._id)) ?? fail(404, NONE_YET);
  return { admission, doctor, summary };
}

export const getSummary = handle(async (req, res) => {
  const { orgId: org } = req;
  const admission = await findAdmission(req);
  await assertPatientAccess(req, admission.patient);
  let summary = await summaryOf(org, admission._id);
  if (!summary) {
    if (!can(req.user, "discharge", "create") || !treats(admission, await linkedDoctor(req))) fail(404, NONE_YET);
    try {
      summary = (await DischargeSummary.create({ org, admission: admission._id, patient: admission.patient })).toObject();
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      summary = (await summaryOf(org, admission._id)) ?? fail(404, NONE_YET);
    }
  }
  await logAccess(req, admission.patient, "discharge");
  ok(res, summaryView(summary));
});

const TEXTS = { finalDiagnosis: 2000, presentingHistory: 4000, hospitalCourse: 6000, procedures: 3000, investigations: 4000, conditionAtDischarge: 2000, advice: 3000 } as const;

export const saveSummary = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const version = versionOf(body.version);
  const { summary } = await findForWriting(req);
  if (summary.status === "signed") fail(409, SIGNED);
  const set: Partial<IDischargeSummary> = {};
  for (const key of Object.keys(TEXTS) as (keyof typeof TEXTS)[]) if (key in body) set[key] = text(body[key], TEXTS[key]);
  if ("dischargeType" in body) set.dischargeType = oneOf(body.dischargeType, DISCHARGE_TYPES, "Discharge type");
  if ("items" in body) set.items = await readRxItems(org, body.items);
  const clearFollowUp = "followUpOn" in body && !body.followUpOn;
  if (body.followUpOn) {
    set.followUpOn = calendarDay(body.followUpOn, "Follow-up date");
    if (set.followUpOn < today()) fail(400, "The follow-up date has passed");
  }
  const saved = await DischargeSummary.findOneAndUpdate(
    { _id: summary._id, org, version, status: "draft" },
    { $set: set, $inc: { version: 1 }, ...(clearFollowUp ? { $unset: { followUpOn: 1 } } : {}) },
    { new: true },
  ).lean();
  if (!saved) return fail(409, (await DischargeSummary.exists({ _id: summary._id, org, status: "signed" })) ? SIGNED : CHANGED_ELSEWHERE);
  ok(res, summaryView(saved));
});

/** Moves the admission on after signing. Safe to repeat. */
const markReady = (admission: Lean<IAdmission>, summary: Lean<IDischargeSummary>) =>
  Admission.updateOne({ _id: admission._id, org: admission.org, status: "admitted" }, { $set: { status: "discharge_ready", dischargeType: summary.dischargeType } });

export const signSummary = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const { admission, doctor: doctorId, summary } = await findForWriting(req);
  if (summary.status === "signed") {
    await markReady(admission, summary);
    return ok(res, summaryView(summary));
  }
  const version = versionOf(body.version);
  if (version !== summary.version) fail(409, CHANGED_ELSEWHERE);
  if (!summary.finalDiagnosis) fail(400, "Write the final diagnosis before signing.");
  assertCompleteItems(summary.items);
  const [patient, doctor] = await Promise.all([Patient.findOne({ _id: admission.patient, org }).lean(), Doctor.findOne({ _id: doctorId, org }).select("name regNo").lean()]);
  if (!patient || !doctor) return fail(404, "This record was not found.");
  const allergyAck = await clearAllergies(org, patient, summary.items, body.allergyAck);
  const signed = await DischargeSummary.findOneAndUpdate(
    { _id: summary._id, org, version, status: "draft" },
    { $set: { status: "signed", signedAt: new Date(), signedBy: { _id: doctor._id, name: doctor.name, regNo: doctor.regNo }, ...(allergyAck ? { allergyAck } : {}) }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!signed) {
    const now = await summaryOf(org, admission._id);
    if (now?.status !== "signed") return fail(409, CHANGED_ELSEWHERE);
    await markReady(admission, now);
    return ok(res, summaryView(now));
  }
  await markReady(admission, signed);
  await logActivity(req, { action: "sign", entity: "discharge", entityId: signed._id, summary: `Signed the discharge summary of ${admission.ipdNo}${allergyAck ? " with an allergy reason" : ""}` });
  ok(res, summaryView(signed));
});

export const addSummaryAddendum = handle(async (req, res) => {
  const { admission, summary } = await findForWriting(req);
  const note = required(req.body.text, "Write the addendum", 2000);
  const updated = await DischargeSummary.findOneAndUpdate(
    { _id: summary._id, org: req.orgId, status: "signed" },
    { $push: { addenda: { text: note, by: byUser(req), at: new Date() } } },
    { new: true },
  ).lean();
  if (!updated) return fail(409, "Sign the summary first.");
  await logActivity(req, { action: "update", entity: "discharge", entityId: summary._id, summary: `Added an addendum to the discharge summary of ${admission.ipdNo}` });
  ok(res, summaryView(updated));
});

export const printSummary = handle(async (req, res) => {
  const { orgId: org } = req;
  const admission = await findAdmission(req);
  const patient = await assertPatientAccess(req, admission.patient);
  const summary = await summaryOf(org, admission._id);
  if (summary?.status !== "signed") return fail(409, "This summary is not signed yet.");
  await logAccess(req, patient._id, "print");
  const [stay, settings] = await Promise.all([admissionView(req, admission), hospitalSettings(org)]);
  ok(res, { admission: stay, patient: patientView(req, patient), summary: summaryView(summary), settings });
});
