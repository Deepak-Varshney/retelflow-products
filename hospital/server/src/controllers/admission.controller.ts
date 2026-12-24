import type { Request } from "express";
import { Types, type FilterQuery } from "mongoose";
import { ADMISSION_STATUSES } from "../config/lists";
import { can } from "../middleware/auth";
import Admission, { type IAdmission } from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Bed, { type IBed } from "../models/bed.model";
import Bill from "../models/bill.model";
import type { Lean } from "../models/clinicalParts";
import { nextNumber } from "../models/counter.model";
import DischargeSummary from "../models/dischargeSummary.model";
import Doctor from "../models/doctor.model";
import MedicationOrder from "../models/medicationOrder.model";
import Ward, { type IWard } from "../models/ward.model";
import { admissionRows, admissionView } from "../services/admission.service";
import { matchingPatients } from "../services/patient.service";
import { assertPatientAccess, isLimited, linkedDoctor, ownListOnly, scopeFilter, treats } from "../services/scope.service";
import { fail, handle, list, objectId, ok, oneOf, page, phoneNumber, rx, text } from "../utils/http";
import { asList, asObject, byUser, isDuplicate, rangeOf, requestKeyOf, required } from "../utils/input";
import { logActivity } from "../utils/log";
import { keyId } from "../utils/requests";
import { dayRange } from "../utils/time";

const BED_GONE = "This bed is no longer free. Pick another.";
const BILL_MADE = "The final bill is already made. Cancel it to move the patient.";

export const findAdmission = async (req: Request): Promise<Lean<IAdmission>> =>
  (await Admission.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? fail(404, "This record was not found.");

/** Doctors change only admissions they treat. The front desk works on all of them. */
async function assertMayChange(req: Request, admission: Pick<IAdmission, "doctor" | "coDoctors">) {
  const own = await ownListOnly(req);
  if (own && !treats(admission, own)) fail(403, "Only the doctors of this admission can do this.");
}

async function readCoDoctors(org: Types.ObjectId, value: unknown, primary: Types.ObjectId) {
  const ids = [...new Set(asList(value, 10, "Other doctors").map((id) => String(objectId(id, "Doctor"))))].filter((id) => id !== String(primary)).map((id) => new Types.ObjectId(id));
  if (ids.length && (await Doctor.countDocuments({ org, _id: { $in: ids } })) !== ids.length) fail(400, "A doctor was not found");
  return ids;
}

function readAttendant(value: unknown) {
  const row = asObject(value);
  return { name: text(row.name, 100), phone: phoneNumber(row.phone), relation: text(row.relation, 40) };
}

/** Takes a free bed for one admission. Only one caller can win. */
async function claimBed(org: Types.ObjectId, bedId: unknown, admission: Types.ObjectId): Promise<{ bed: Lean<IBed>; ward: Lean<IWard> }> {
  const _id = objectId(bedId, "Bed");
  const known = await Bed.findOne({ _id, org }).select("ward").lean();
  const ward = known && (await Ward.findOne({ _id: known.ward, org, active: true }).lean());
  if (!ward) return fail(404, "This bed was not found.");
  const bed = await Bed.findOneAndUpdate({ _id, org, status: "free" }, { $set: { status: "occupied", admission } }, { new: true }).lean();
  return bed ? { bed, ward } : fail(409, BED_GONE);
}

/** The stay that another copy of the same form is making. It holds the bed a moment before the stay is saved. */
async function stayOfCopy(org: Types.ObjectId, admission: Types.ObjectId): Promise<Lean<IAdmission> | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const [stay, holdsBed] = await Promise.all([Admission.findOne({ _id: admission, org }).lean(), Bed.exists({ org, admission })]);
    if (stay || !holdsBed) return stay;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

const freeBed = (org: Types.ObjectId, bed: Types.ObjectId, admission: Types.ObjectId, status: "free" | "cleaning") =>
  Bed.updateOne({ _id: bed, org, admission, status: "occupied" }, { $set: { status }, $unset: { admission: 1 } });

const stayIn = (bed: Lean<IBed>, ward: Lean<IWard>, from: Date) => ({ bed: bed._id, bedLabel: bed.label, ward: ward._id, wardName: ward.name, wardType: ward.type, ratePaise: ward.ratePaise, from });

export const listAdmissions = handle(async (req, res) => {
  const { orgId: org, query } = req;
  const { limit, skip } = page(req);
  const filter: FilterQuery<IAdmission> = { org };
  const all: FilterQuery<IAdmission>[] = [];
  if (query.status) filter.status = oneOf(query.status, ADMISSION_STATUSES, "Status");
  if (query.ward) filter.ward = objectId(query.ward, "Ward");
  if (query.doctor) filter.doctor = objectId(query.doctor, "Doctor");
  if (query.from || query.to) {
    const { from, to } = rangeOf(req);
    filter.admittedAt = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  }
  if (query.q) all.push({ $or: [{ ipdNo: rx(query.q) }, { patient: { $in: await matchingPatients(org, query.q) } }] });
  if (isLimited(req)) {
    const doctor = await linkedDoctor(req);
    all.push(doctor ? { $or: [{ doctor }, { coDoctors: doctor }] } : await scopeFilter(req));
  }
  if (all.length) filter.$and = all;
  const [rows, total] = await Promise.all([Admission.find(filter).sort({ admittedAt: -1, _id: 1 }).skip(skip).limit(limit).lean(), Admission.countDocuments(filter)]);
  list(res, await admissionRows(req, rows), total, req);
});

export const getAdmission = handle(async (req, res) => {
  const admission = await findAdmission(req);
  await assertPatientAccess(req, admission.patient);
  ok(res, await admissionView(req, admission));
});

export const createAdmission = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const first = await Admission.findOne({ org, requestKey }).lean();
  if (first) return ok(res, await admissionView(req, first));

  const patient = await assertPatientAccess(req, body.patient);
  const doctor = (await Doctor.findOne({ _id: objectId(body.doctor, "Doctor"), org, active: true }).select("name").lean()) ?? fail(400, "Choose a doctor");
  const coDoctors = await readCoDoctors(org, body.coDoctors, doctor._id);
  await assertMayChange(req, { doctor: doctor._id, coDoctors });
  const reason = required(body.reason, "Enter the reason for admission", 300);
  const attendant = readAttendant(body.attendant);
  const appointment = body.appointment ? objectId(body.appointment, "Visit") : undefined;
  if (appointment && !(await Appointment.exists({ _id: appointment, org, patient: patient._id }))) fail(400, "This visit belongs to another patient");
  // The id comes from the request, so two copies of it are known to be the same stay.
  const _id = keyId(org, `admission:${requestKey}`);
  const active = await Admission.findOne({ org, activeKey: String(patient._id) }).lean();
  if (active?._id.equals(_id)) return ok(res, await admissionView(req, active));
  if (active) fail(409, "This patient is already admitted.");

  const ipdNo = `IP-${String(await nextNumber(org, "ipd")).padStart(6, "0")}`;
  const claimed = await claimBed(org, body.bed, _id).catch(async (err) => (await stayOfCopy(org, _id)) ?? Promise.reject(err));
  if ("ipdNo" in claimed) return ok(res, await admissionView(req, claimed));
  const { bed, ward } = claimed;
  let admission: Lean<IAdmission>;
  try {
    const admittedAt = new Date();
    admission = (
      await Admission.create({
        _id,
        org,
        ipdNo,
        patient: patient._id,
        activeKey: String(patient._id),
        doctor: doctor._id,
        coDoctors,
        ward: ward._id,
        bed: bed._id,
        appointment,
        admittedAt,
        reason,
        provisionalDiagnosis: text(body.provisionalDiagnosis, 500),
        attendant,
        stays: [stayIn(bed, ward, admittedAt)],
        requestKey,
      })
    ).toObject();
  } catch (err) {
    await freeBed(org, bed._id, _id, "free");
    const same = isDuplicate(err) ? await Admission.findOne({ org, requestKey }).lean() : null;
    if (same) return ok(res, await admissionView(req, same));
    if (isDuplicate(err, "activeKey")) fail(409, "This patient is already admitted.");
    throw err;
  }
  await logActivity(req, { action: "create", entity: "admission", entityId: _id, summary: `Admitted ${patient.uhid} as ${ipdNo}, ${ward.name} bed ${bed.label}` });
  ok(res, await admissionView(req, admission), 201);
});

export const updateAdmission = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const admission = await findAdmission(req);
  await assertMayChange(req, admission);
  const set: Partial<IAdmission> = {};
  if (body.doctor) {
    const doctor = (await Doctor.exists({ _id: objectId(body.doctor, "Doctor"), org, active: true })) ?? fail(400, "Choose a doctor");
    set.doctor = objectId(String(doctor._id));
  }
  if ("coDoctors" in body || set.doctor) set.coDoctors = await readCoDoctors(org, "coDoctors" in body ? body.coDoctors : admission.coDoctors, set.doctor ?? admission.doctor);
  if ("attendant" in body) set.attendant = readAttendant(body.attendant);
  if ("provisionalDiagnosis" in body) {
    if (!can(req.user, "clinical", "update")) fail(403, "Only a doctor or nurse can change the diagnosis.");
    await assertPatientAccess(req, admission.patient);
    set.provisionalDiagnosis = text(body.provisionalDiagnosis, 500);
  }
  const updated = await Admission.findOneAndUpdate({ _id: admission._id, org, status: { $ne: "discharged" } }, { $set: set }, { new: true }).lean();
  if (!updated) return fail(409, "This patient has been discharged.");
  await logActivity(req, { action: "update", entity: "admission", entityId: admission._id, summary: `Updated ${admission.ipdNo}` });
  ok(res, await admissionView(req, updated));
});

export const transfer = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const admission = await findAdmission(req);
  await assertMayChange(req, admission);
  const reason = required(body.reason, "Enter a reason", 300);
  if (admission.status === "discharged") fail(409, "This patient has been discharged.");
  if (admission.finalBill) fail(409, BILL_MADE);
  if (objectId(body.bed, "Bed").equals(admission.bed)) fail(409, "The patient is already in this bed.");

  const { bed, ward } = await claimBed(org, body.bed, admission._id);
  const now = new Date();
  const last = admission.stays.length - 1;
  const stays = [...admission.stays.map((stay, i) => (i === last ? { ...stay, to: now } : stay)), { ...stayIn(bed, ward, now), reason }];
  let updated: Lean<IAdmission> | null = null;
  try {
    // The old bed and number of stays are part of the filter, so two transfers at once cannot both apply.
    updated = await Admission.findOneAndUpdate(
      { _id: admission._id, org, bed: admission.bed, stays: { $size: admission.stays.length }, status: { $ne: "discharged" }, finalBill: { $exists: false } },
      { $set: { bed: bed._id, ward: ward._id, stays } },
      { new: true },
    ).lean();
  } finally {
    if (!updated) await freeBed(org, bed._id, admission._id, "free");
  }
  if (!updated) return fail(409, "This admission has changed. Reload to see the latest.");
  await freeBed(org, admission.bed, admission._id, "cleaning");
  await logActivity(req, { action: "transfer", entity: "admission", entityId: admission._id, summary: `Moved ${admission.ipdNo} from bed ${admission.stays[last].bedLabel} to ${ward.name} bed ${bed.label}` });
  ok(res, await admissionView(req, updated));
});

/** Everything that follows a discharge. Safe to repeat when a step was missed. */
async function finishLeaving(req: Request, admission: Lean<IAdmission>) {
  await Promise.all([
    MedicationOrder.updateMany({ org: req.orgId, admission: admission._id, status: "active" }, { $set: { status: "stopped", stopped: { reason: "Discharged", by: byUser(req), at: admission.dischargedAt } } }),
    freeBed(req.orgId, admission.bed, admission._id, "cleaning"),
  ]);
}

export const leave = handle(async (req, res) => {
  const { orgId: org } = req;
  const admission = await findAdmission(req);
  await assertMayChange(req, admission);
  if (admission.status === "discharged") {
    await finishLeaving(req, admission);
    return ok(res, await admissionView(req, admission));
  }
  const [summary, bill] = await Promise.all([
    DischargeSummary.exists({ org, admission: admission._id, status: "signed" }),
    admission.finalBill ? Bill.findOne({ _id: admission.finalBill, org, status: "issued" }).select("balancePaise").lean() : null,
  ]);
  if (!summary || admission.status !== "discharge_ready") fail(409, "The doctor has not signed the discharge summary yet.");
  if (!bill) return fail(409, "Make the final bill first.");
  const dueReason = text(req.body.dueReason, 300);
  if (bill.balancePaise > 0 && !dueReason) fail(422, "The bill is not fully paid. Enter a reason to let the patient leave.");

  const now = new Date();
  const last = admission.stays.length - 1;
  const updated = await Admission.findOneAndUpdate(
    { _id: admission._id, org, status: "discharge_ready", finalBill: admission.finalBill, bed: admission.bed },
    {
      $set: { status: "discharged", dischargedAt: now, dueReason: bill.balancePaise > 0 ? dueReason : "", stays: admission.stays.map((stay, i) => (i === last ? { ...stay, to: now } : stay)) },
      $unset: { activeKey: 1 },
    },
    { new: true },
  ).lean();
  if (!updated) return fail(409, "This admission has changed. Reload to see the latest.");
  await finishLeaving(req, updated);
  await logActivity(req, { action: "discharge", entity: "admission", entityId: admission._id, summary: `Discharged ${admission.ipdNo}${bill.balancePaise > 0 ? " with a balance due" : ""}` });
  ok(res, await admissionView(req, updated));
});
