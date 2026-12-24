import type { Request } from "express";
import { Types, type FilterQuery } from "mongoose";
import type { AccessView } from "../config/lists";
import { can } from "../middleware/auth";
import AccessEntry from "../models/accessEntry.model";
import AccessGrant from "../models/accessGrant.model";
import Admission, { type IAdmission } from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Doctor from "../models/doctor.model";
import LabOrder from "../models/labOrder.model";
import Patient, { type IPatient } from "../models/patient.model";
import type { Lean } from "../models/clinicalParts";
import { fail, objectId } from "../utils/http";
import { today } from "../utils/time";

/** Contract section 3: a permission says what a role may do, this file says to which patients. */

const linked = new WeakMap<Request, Promise<Types.ObjectId | null>>();

/** The doctor profile this login belongs to. Needs a role that may read charts. */
export function linkedDoctor(req: Request): Promise<Types.ObjectId | null> {
  const known = linked.get(req);
  if (known) return known;
  const { linkedTo } = req.user;
  const lookup =
    linkedTo && can(req.user, "clinical", "read")
      ? Doctor.exists({ _id: linkedTo, org: req.orgId }).then((row) => (row ? new Types.ObjectId(String(row._id)) : null))
      : Promise.resolve(null);
  linked.set(req, lookup);
  return lookup;
}

/** True when the row limits of section 3 apply. Roles without charts are limited by what the response contains. */
export const isLimited = (req: Request) => can(req.user, "clinical", "read") && !can(req.user, "all-patients", "read");

/** The doctor whose rows alone may be used, or null. People with front desk rights work on every doctor's list. */
export const ownListOnly = async (req: Request) => (can(req.user, "appointments", "create") ? null : linkedDoctor(req));

/** Limits visit lists: a doctor to their own list, a nurse to patients in scope, the front desk not at all. */
export async function visitFilter(req: Request): Promise<{ doctor?: Types.ObjectId; patient?: { $in: Types.ObjectId[] } }> {
  const own = await ownListOnly(req);
  if (own) return { doctor: own };
  return can(req.user, "appointments", "create") ? {} : scopeFilter(req);
}

const grantFilter = (req: Request) => ({ org: req.orgId, user: req.user._id, expiresAt: { $gt: new Date() } });

const treatedBy = (doctor: Types.ObjectId): FilterQuery<IAdmission> => ({ $or: [{ doctor }, { coDoctors: doctor }] });

const inHospital = (): FilterQuery<IAdmission> => ({ $or: [{ status: { $ne: "discharged" } }, { dischargedAt: { $gte: new Date(Date.now() - 86_400_000) } }] });

export async function canOpenPatient(req: Request, patientId: Types.ObjectId): Promise<boolean> {
  if (!isLimited(req)) return true;
  const doctor = await linkedDoctor(req);
  const base = { org: req.orgId, patient: patientId };
  const found = await Promise.all([
    AccessGrant.exists({ ...grantFilter(req), patient: patientId }),
    ...(doctor
      ? [
          Appointment.exists({ ...base, doctor, status: { $ne: "cancelled" } }),
          Admission.exists({ ...base, ...treatedBy(doctor) }),
          LabOrder.exists({ ...base, doctor }),
        ]
      : [Appointment.exists({ ...base, date: today(), status: { $ne: "cancelled" } }), Admission.exists({ ...base, ...inHospital() })]),
  ]);
  return found.some(Boolean);
}

const scoped = new WeakMap<Request, Promise<Types.ObjectId[] | null>>();

/** Ids of the patients in scope, or null when there is no limit. */
export function scopeIds(req: Request): Promise<Types.ObjectId[] | null> {
  const known = scoped.get(req);
  if (known) return known;
  const lookup = findScope(req);
  scoped.set(req, lookup);
  return lookup;
}

async function findScope(req: Request): Promise<Types.ObjectId[] | null> {
  if (!isLimited(req)) return null;
  const { orgId: org } = req;
  const doctor = await linkedDoctor(req);
  const lists = await Promise.all([
    AccessGrant.distinct("patient", grantFilter(req)),
    ...(doctor
      ? [
          Appointment.distinct("patient", { org, doctor, status: { $ne: "cancelled" } }),
          Admission.distinct("patient", { org, ...treatedBy(doctor) }),
          LabOrder.distinct("patient", { org, doctor }),
        ]
      : [Appointment.distinct("patient", { org, date: today(), status: { $ne: "cancelled" } }), Admission.distinct("patient", { org, ...inHospital() })]),
  ]);
  const ids = new Map(lists.flat().map((id) => [String(id), id as Types.ObjectId]));
  return [...ids.values()];
}

/** Limits any collection with a `patient` field to the patients in scope. */
export async function scopeFilter(req: Request): Promise<{ patient?: { $in: Types.ObjectId[] } }> {
  const ids = await scopeIds(req);
  return ids ? { patient: { $in: ids } } : {};
}

/** The same limit for the Patient collection itself. */
export async function patientFilter(req: Request): Promise<{ _id?: { $in: Types.ObjectId[] } }> {
  const ids = await scopeIds(req);
  return ids ? { _id: { $in: ids } } : {};
}

/** Records who opened which patient. Repeats within 5 minutes stay one row, and a failure never blocks the record. */
export async function logAccess(req: Request, patientId: Types.ObjectId, view: AccessView) {
  try {
    const grant = await AccessGrant.findOne({ ...grantFilter(req), patient: patientId }).sort({ createdAt: -1 }).select("reason").lean();
    await AccessEntry.updateOne(
      { org: req.orgId, user: req.user._id, patient: patientId, view, bucket: Math.floor(Date.now() / 300_000) },
      { $setOnInsert: { userName: req.user.name, roleName: req.user.roleName, reason: grant?.reason ?? "" } },
      { upsert: true },
    );
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) console.error("[access] log failed:", err);
  }
}

/** Loads a patient of this hospital and stops when they are out of scope. Writes the access log when `view` is given. */
export async function assertPatientAccess(req: Request, patientId: unknown, view?: AccessView): Promise<Lean<IPatient>> {
  const _id = objectId(patientId, "Patient");
  const [patient, allowed] = await Promise.all([Patient.findOne({ _id, org: req.orgId }).lean(), canOpenPatient(req, _id)]);
  if (!patient) return fail(404, "This record was not found.");
  if (!allowed) fail(403, "You have not treated this patient. Give a reason to open the chart.");
  if (view) await logAccess(req, _id, view);
  return patient;
}

export const treats = (admission: Pick<IAdmission, "doctor" | "coDoctors">, doctor: Types.ObjectId | null) =>
  Boolean(doctor && (admission.doctor.equals(doctor) || admission.coDoctors.some((id) => id.equals(doctor))));

/** Clinical writes on an admission belong to its own doctors. */
export async function assertTreatingDoctor(req: Request, admission: Pick<IAdmission, "doctor" | "coDoctors">): Promise<Types.ObjectId> {
  const doctor = await linkedDoctor(req);
  if (!doctor) return fail(403, "Your login is not linked to a doctor profile. Ask your admin.");
  if (!treats(admission, doctor)) fail(403, "Only the doctors of this admission can do this.");
  return doctor;
}
