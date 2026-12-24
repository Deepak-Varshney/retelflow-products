import type { Request } from "express";
import type { Types } from "mongoose";
import type { ResultFlag, Sex } from "../config/lists";
import { can } from "../middleware/auth";
import Admission from "../models/admission.model";
import Doctor from "../models/doctor.model";
import LabOrder, { type ILabOrder, type ILabResult } from "../models/labOrder.model";
import type { ILabParameter, ILabRange } from "../models/labTest.model";
import { fail, text } from "../utils/http";
import type { Body } from "../utils/input";
import { paidSources } from "./charge.service";
import { notify } from "./notify.service";
import { patientBands } from "./patient.service";

export const NOT_DONE = "Not done";

/** The range for this person: one for their exact sex first, then one for any sex. */
function rangeFor(ranges: ILabRange[], sex: Sex, days: number) {
  const fits = ranges.filter((r) => r.ageFromDays <= days && days <= r.ageToDays);
  return fits.find((r) => r.sex === sex) ?? fits.find((r) => r.sex === "any");
}

/** Copies a test's parameters and ranges, so later changes to the test never touch old reports. */
export const blankResults = (parameters: ILabParameter[], sex: Sex, days: number): ILabResult[] =>
  parameters.map((p) => {
    const range = rangeFor(p.ranges, sex, days);
    return {
      key: p.key,
      name: p.name,
      unit: p.unit,
      kind: p.kind,
      choices: p.choices,
      value: null,
      low: range?.low ?? null,
      high: range?.high ?? null,
      criticalLow: range?.criticalLow ?? null,
      criticalHigh: range?.criticalHigh ?? null,
      rangeText: range?.text ?? "",
      flag: null,
    };
  });

/** Compares a number with the copied range. Text and choices have no flag. */
export function flagFor(result: ILabResult): ResultFlag | null {
  if (result.kind !== "number" || !result.value || result.value === NOT_DONE) return null;
  const n = Number(result.value);
  const { low, high, criticalLow, criticalHigh } = result;
  if (criticalLow !== null && n <= criticalLow) return "critical_low";
  if (criticalHigh !== null && n >= criticalHigh) return "critical_high";
  if (low !== null && n < low) return "low";
  if (high !== null && n > high) return "high";
  return low === null && high === null ? null : "normal";
}

export const isCritical = (r: ILabResult) => r.flag === "critical_low" || r.flag === "critical_high";

function readValue(result: ILabResult, value: unknown): string | null {
  const raw = text(value, result.kind === "text" ? 500 : 60);
  if (!raw) return null;
  if (raw.toLowerCase() === NOT_DONE.toLowerCase()) return NOT_DONE;
  if (result.kind === "number" && !/^-?\d{1,9}(\.\d{1,6})?$/.test(raw)) fail(400, `${result.name} must be a number or "${NOT_DONE}".`);
  if (result.kind === "choice" && !result.choices.includes(raw)) fail(400, `Choose a listed value for ${result.name}.`);
  return raw;
}

/** Puts entered values into an order's tests and works out the flags again. */
export function applyResults(order: Pick<ILabOrder, "tests">, entries: Body[], complete: boolean) {
  const values = new Map<string, unknown>();
  for (const entry of entries) {
    const key = `${text(entry.test, 40)}:${text(entry.key, 60)}`;
    if (!order.tests.some((t) => t.results.some((r) => `${t.test}:${r.key}` === key))) fail(400, "A value does not belong to this order. Reload the page.");
    values.set(key, entry.value);
  }
  const tests = order.tests.map((t) => ({
    ...t,
    results: t.results.map((r) => {
      const key = `${t.test}:${r.key}`;
      const next = { ...r, value: values.has(key) ? readValue(r, values.get(key)) : r.value };
      return { ...next, flag: flagFor(next) };
    }),
  }));
  const all = tests.flatMap((t) => t.results);
  const missing = all.find((r) => r.value === null);
  if (complete && missing) fail(400, `Enter ${missing.name}, or write "${NOT_DONE}".`);
  return { tests, hasAbnormal: all.some((r) => r.flag && r.flag !== "normal"), hasCritical: all.some(isCritical) };
}

/** Tells the ordering doctor, and for inpatients the primary doctor. Never says what the result is. */
export async function notifyDoctors(order: ILabOrder, title: string, { alsoPrimary = false } = {}) {
  const { org } = order;
  const admission = alsoPrimary && order.admission ? await Admission.findOne({ _id: order.admission, org }).select("doctor").lean() : null;
  const doctors = await Doctor.find({ org, _id: { $in: [order.doctor, admission?.doctor].filter(Boolean) }, user: { $exists: true } })
    .select("user")
    .lean();
  const href = order.admission ? `/bedside/${order.admission}` : `/chart/${order.patient}`;
  await notify({ org, users: doctors.flatMap((d) => d.user ?? []), title, body: `Lab order ${order.orderNo}`, href });
}

/** Lab orders in the shape the web reads. Results and notes are blank without `lab-results:read`. */
export async function labOrderViews(req: Request, orders: ILabOrder[]) {
  const { orgId: org } = req;
  const open = can(req.user, "lab-results", "read");
  const sources = orders.flatMap((o) => o.tests.map((t) => `${o._id}:${t.test}`));
  const [bands, doctors, paid] = await Promise.all([
    patientBands(req, orders.map((o) => o.patient)),
    Doctor.find({ org, _id: { $in: orders.flatMap((o) => o.doctor ?? []) } }).select("name").lean(),
    paidSources(org, "lab", sources),
  ]);
  const names = new Map(doctors.map((d) => [String(d._id), d.name]));
  return orders.map((o) => ({
    _id: o._id,
    orderNo: o.orderNo,
    patient: bands.get(String(o.patient)) ?? null,
    doctor: o.doctor ? { _id: o.doctor, name: names.get(String(o.doctor)) ?? "" } : null,
    referredBy: o.referredBy,
    appointment: o.appointment ?? null,
    admission: o.admission ?? null,
    priority: o.priority,
    clinicalNote: open ? o.clinicalNote : "",
    status: o.status,
    tests: o.tests.map((t) => ({
      test: t.test,
      name: t.name,
      sampleType: t.sampleType,
      results: open ? t.results.map(({ criticalLow: _low, criticalHigh: _high, ...result }) => result) : [],
    })),
    hasAbnormal: open && o.hasAbnormal,
    hasCritical: open && o.hasCritical,
    orderedAt: o.createdAt,
    sampleNo: o.sampleNo ?? null,
    collectedAt: o.collectedAt ?? null,
    collectedBy: o.collectedBy ?? null,
    resultedAt: o.resultedAt ?? null,
    resultedBy: o.resultedBy ?? null,
    verifiedAt: o.verifiedAt ?? null,
    verifiedBy: o.verifiedBy ?? null,
    seenAt: o.seenAt ?? null,
    comment: open ? o.comment : "",
    revisions: open ? o.revisions.map(({ reason, by, at }) => ({ reason, by, at })) : [],
    paid: o.tests.every((t) => !t.pricePaise || paid.has(`${o._id}:${t.test}`)),
    version: o.version,
  }));
}

/** Which of these appointments still wait for a lab report. */
export async function pendingLabAppointments(org: Types.ObjectId, appointments: Types.ObjectId[]): Promise<Set<string>> {
  if (!appointments.length) return new Set();
  const ids = await LabOrder.distinct("appointment", { org, appointment: { $in: appointments }, status: { $in: ["ordered", "collected", "resulted"] } });
  return new Set(ids.map(String));
}
