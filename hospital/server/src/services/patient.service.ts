import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { can } from "../middleware/auth";
import type { Lean } from "../models/clinicalParts";
import Patient, { type IPatient } from "../models/patient.model";
import { rx, text } from "../utils/http";
import { daysBetween, today } from "../utils/time";

type AgeFields = Pick<IPatient, "dob" | "ageYears" | "ageOn">;

/** "ravi kumar" from "Ravi  Kumar." */
export const nameKeyOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Whole months from one calendar day to another. */
function monthsBetween(from: string, to: string) {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

export function ageYearsOf(p: AgeFields, on = today()): number {
  if (p.dob) return Math.max(Math.floor(monthsBetween(p.dob, on) / 12), 0);
  return (p.ageYears ?? 0) + Math.max(Math.floor(monthsBetween(p.ageOn ?? on, on) / 12), 0);
}

/** Age in days, for choosing lab ranges. */
export function ageDays(p: AgeFields, on = today()): number {
  if (p.dob) return Math.max(daysBetween(p.dob, on), 0);
  return Math.floor((p.ageYears ?? 0) * 365.25) + Math.max(daysBetween(p.ageOn ?? on, on), 0);
}

export function ageText(p: AgeFields): string {
  if (p.dob) {
    const months = monthsBetween(p.dob, today());
    if (months < 1) return `${ageDays(p)} d`;
    if (months < 24) return `${months} m`;
  }
  return `${ageYearsOf(p)} y`;
}

const seesAllergies = (req: Request) => can(req.user, "clinical", "read") || can(req.user, "sales", "create");

export function patientBand(req: Request, p: Lean<IPatient>) {
  const allergies = seesAllergies(req);
  return {
    _id: String(p._id),
    uhid: p.uhid,
    name: p.name,
    sex: p.sex,
    age: ageText(p),
    phone: p.phone,
    bloodGroup: p.bloodGroup ?? null,
    allergyStatus: allergies ? p.allergyStatus : null,
    allergies: allergies ? p.allergies : [],
  };
}
export type PatientBand = ReturnType<typeof patientBand>;

export async function patientBands(req: Request, ids: (Types.ObjectId | null | undefined)[]): Promise<Map<string, PatientBand>> {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const rows = await Patient.find({ org: req.orgId, _id: { $in: unique } }).lean();
  return new Map(rows.map((row) => [String(row._id), patientBand(req, row)]));
}

/** The full record. `clinical: false` leaves conditions out even for people who may read charts. */
export function patientView(req: Request, p: Lean<IPatient>, { clinical = true } = {}) {
  return {
    ...patientBand(req, p),
    dob: p.dob ?? null,
    ageYears: p.ageYears ?? null,
    altPhone: p.altPhone,
    guardianName: p.guardianName,
    address: p.address,
    city: p.city,
    pincode: p.pincode,
    conditions: clinical && can(req.user, "clinical", "read") ? p.conditions : [],
    messageConsent: p.messageConsent,
    noticeGivenAt: p.noticeGivenAt ?? null,
    createdAt: p.createdAt,
  };
}

type Identity = AgeFields & Pick<IPatient, "nameKey" | "phone">;

/** Why a stored patient looks like the one being typed. `strong` matches block a new record until confirmed. */
export function duplicateReason(row: Lean<IPatient>, input: Identity): { reason: string; strong: boolean } | null {
  const samePhone = Boolean(input.phone) && row.phone === input.phone;
  const sameDob = Boolean(input.dob) && row.dob === input.dob;
  const firstWord = input.nameKey.split(" ")[0];
  if (samePhone && firstWord && row.nameKey.split(" ")[0] === firstWord) return { reason: "Same phone and first name", strong: true };
  if (samePhone && sameDob) return { reason: "Same phone and date of birth", strong: true };
  const aged = Boolean(input.dob || input.ageYears !== undefined);
  if (input.nameKey && row.nameKey === input.nameKey && aged && Math.abs(ageYearsOf(row) - ageYearsOf(input)) <= 2) return { reason: "Same name and similar age", strong: true };
  return samePhone ? { reason: "Same phone", strong: false } : null;
}

export async function findDuplicates(org: Types.ObjectId, input: Identity) {
  const either = [...(input.phone ? [{ phone: input.phone }] : []), ...(input.nameKey ? [{ nameKey: input.nameKey }] : [])];
  if (!either.length) return [];
  const rows = await Patient.find({ org, $or: either }).sort({ createdAt: -1 }).limit(60).lean();
  return rows
    .flatMap((row) => {
      const match = duplicateReason(row, input);
      return match ? [{ row, ...match }] : [];
    })
    .sort((a, b) => Number(b.strong) - Number(a.strong));
}

/** Finds patients by name, phone or UHID. */
export function patientSearch(value: unknown): FilterQuery<IPatient> {
  const q = text(value, 80);
  const digits = q.replace(/\D/g, "");
  const name = nameKeyOf(q);
  const either: FilterQuery<IPatient>[] = [{ uhid: rx(q) }];
  if (name) either.push({ nameKey: rx(name) });
  if (digits.length > 2 && !/\p{L}/u.test(q)) either.push({ phone: rx(digits.slice(-10)) });
  return { $or: either };
}

/** Ids for list filters that search by patient. */
export const matchingPatients = (org: Types.ObjectId, q: unknown) =>
  Patient.find({ org, ...patientSearch(q) })
    .select("_id")
    .limit(500)
    .lean()
    .then((rows) => rows.map((row) => row._id));
