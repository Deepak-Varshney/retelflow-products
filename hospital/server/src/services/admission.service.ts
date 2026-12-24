import type { Request } from "express";
import type { Types } from "mongoose";
import { BED_STATUSES, type BedStatus } from "../config/lists";
import { can } from "../middleware/auth";
import type { IAdmission } from "../models/admission.model";
import Bed from "../models/bed.model";
import type { Lean } from "../models/clinicalParts";
import Dose, { type IDose } from "../models/dose.model";
import LabOrder from "../models/labOrder.model";
import MedicationOrder, { type IMedicationOrder } from "../models/medicationOrder.model";
import Vitals, { type IVitals } from "../models/vitals.model";
import Ward from "../models/ward.model";
import { momentOf } from "../utils/input";
import { daysBetween, today } from "../utils/time";
import { doctorNames, doseView, orderView, vitalsView } from "./clinical.service";
import { patientBands, type PatientBand } from "./patient.service";

type Stay = Lean<IAdmission>;
type DoctorMap = Awaited<ReturnType<typeof doctorNames>>;

const doctorRef = (doctors: DoctorMap, id: Types.ObjectId) => ({ _id: String(id), name: doctors.get(String(id))?.name ?? "" });

function rowOf(a: Stay, bands: Map<string, PatientBand>, doctors: DoctorMap) {
  const stay = a.stays[a.stays.length - 1];
  const from = today(a.admittedAt);
  return {
    _id: String(a._id),
    ipdNo: a.ipdNo,
    patient: bands.get(String(a.patient))!,
    doctor: doctorRef(doctors, a.doctor),
    ward: { _id: String(a.ward), name: stay.wardName, type: stay.wardType },
    bed: { _id: String(a.bed), label: stay.bedLabel },
    admittedAt: a.admittedAt,
    dischargedAt: a.dischargedAt ?? null,
    status: a.status,
    // The same count the bill uses: the day of leaving is free unless it is also the first day.
    dayCount: a.dischargedAt ? Math.max(daysBetween(from, today(a.dischargedAt)), 1) : daysBetween(from, today()) + 1,
    reason: a.reason,
  };
}
export type AdmissionRow = ReturnType<typeof rowOf>;

export async function admissionRows(req: Request, admissions: Stay[]): Promise<AdmissionRow[]> {
  if (!admissions.length) return [];
  const [bands, doctors] = await Promise.all([patientBands(req, admissions.map((a) => a.patient)), doctorNames(req.orgId, admissions.map((a) => a.doctor))]);
  return admissions.map((a) => rowOf(a, bands, doctors));
}

export async function admissionView(req: Request, a: Stay) {
  const [bands, doctors] = await Promise.all([patientBands(req, [a.patient]), doctorNames(req.orgId, [a.doctor, ...a.coDoctors])]);
  return {
    ...rowOf(a, bands, doctors),
    coDoctors: a.coDoctors.map((id) => doctorRef(doctors, id)),
    provisionalDiagnosis: can(req.user, "clinical", "read") ? a.provisionalDiagnosis : "",
    attendant: { name: a.attendant.name, phone: a.attendant.phone, relation: a.attendant.relation },
    stays: a.stays.map((s) => ({ bed: String(s.bed), bedLabel: s.bedLabel, ward: { _id: String(s.ward), name: s.wardName }, ratePaise: s.ratePaise, from: s.from, to: s.to ?? null })),
    dischargeType: a.dischargeType ?? null,
    finalBill: a.finalBill ? String(a.finalBill) : null,
    depositPaise: a.depositPaise,
  };
}

const HOUR = 3_600_000;

/** True when the order asks for a dose at this day and time: inside its dates, not before it was written, not after it was stopped. */
export function isScheduled(order: Pick<IMedicationOrder, "startOn" | "endOn" | "orderedAt" | "stopped" | "times" | "asNeeded">, date: string, time: string): boolean {
  if (order.asNeeded || !order.times.includes(time) || date < order.startOn || (order.endOn && date > order.endOn)) return false;
  const at = momentOf(date, time).getTime();
  return at >= order.orderedAt.getTime() - HOUR && (!order.stopped || at < order.stopped.at.getTime());
}

/** The medication record of one day. Slots are worked out from the orders and never stored. */
export function doseSlots(orders: Lean<IMedicationOrder>[], date: string, doses: Lean<IDose>[]) {
  const now = Date.now();
  const recorded = doses.filter((d) => !d.voided && d.date === date);
  const timed = orders
    .filter((o) => !o.asNeeded)
    .flatMap((order) => {
      const own = new Map(recorded.filter((d) => d.order.equals(order._id) && d.time).map((d) => [d.time!, d]));
      const times = new Set([...order.times.filter((time) => isScheduled(order, date, time)), ...own.keys()]);
      return [...times].map((time) => {
        const dose = own.get(time);
        const at = momentOf(date, time).getTime();
        const state = dose ? "recorded" : now < at - HOUR ? "upcoming" : now <= at + HOUR ? "due" : "overdue";
        return { order: orderView(order), date, time: time as string | null, state: state as "upcoming" | "due" | "overdue" | "recorded", dose: dose ? doseView(dose) : null };
      });
    })
    .sort((a, b) => a.time!.localeCompare(b.time!));
  const asNeeded = orders
    .filter((o) => o.asNeeded)
    .flatMap((order) => {
      const own = recorded.filter((d) => d.order.equals(order._id)).sort((a, b) => a.givenAt.getTime() - b.givenAt.getTime());
      const view = orderView(order);
      const open = order.status === "active" && date >= order.startOn && (!order.endOn || date <= order.endOn);
      return [
        ...own.map((dose) => ({ order: view, date, time: null, state: "recorded" as const, dose: doseView(dose) })),
        ...(open ? [{ order: view, date, time: null, state: "upcoming" as const, dose: null }] : []),
      ];
    });
  return [...timed, ...asNeeded];
}

/** One card per admission for the ward round. */
export async function roundCards(req: Request, admissions: Stay[]) {
  if (!admissions.length) return [];
  const { orgId: org } = req;
  const ids = admissions.map((a) => a._id);
  const date = today();
  const [rows, latest, orders, doses, results] = await Promise.all([
    admissionRows(req, admissions),
    Vitals.aggregate<{ _id: Types.ObjectId; row: Lean<IVitals> }>([
      { $match: { org, admission: { $in: ids }, voided: { $exists: false } } },
      { $sort: { at: -1 } },
      { $group: { _id: "$admission", row: { $first: "$$ROOT" } } },
    ]),
    MedicationOrder.find({ org, admission: { $in: ids }, status: "active" }).lean(),
    Dose.find({ org, admission: { $in: ids }, date }).lean(),
    can(req.user, "lab-results", "read")
      ? LabOrder.aggregate<{ _id: Types.ObjectId; count: number }>([
          { $match: { org, admission: { $in: ids }, status: { $in: ["resulted", "verified"] }, seenAt: null } },
          { $group: { _id: "$admission", count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
  ]);
  const vitals = new Map(latest.map((v) => [String(v._id), vitalsView(v.row)]));
  const news = new Map(results.map((r) => [String(r._id), r.count]));
  const waiting = new Map<string, { due: number; overdue: number }>();
  for (const slot of doseSlots(orders, date, doses)) {
    if (slot.state !== "due" && slot.state !== "overdue") continue;
    const count = waiting.get(slot.order.admission) ?? { due: 0, overdue: 0 };
    count[slot.state] += 1;
    waiting.set(slot.order.admission, count);
  }
  return rows.map((admission) => ({
    admission,
    latestVitals: vitals.get(admission._id) ?? null,
    dueDoses: waiting.get(admission._id)?.due ?? 0,
    overdueDoses: waiting.get(admission._id)?.overdue ?? 0,
    newResults: news.get(admission._id) ?? 0,
  }));
}

/** Beds of active wards by status. */
export async function bedCounts(org: Types.ObjectId, wards?: Types.ObjectId[]): Promise<Record<BedStatus, number>> {
  const ward = { $in: wards ?? (await Ward.distinct("_id", { org, active: true })) };
  const rows = await Bed.aggregate<{ _id: BedStatus; count: number }>([{ $match: { org, ward } }, { $group: { _id: "$status", count: { $sum: 1 } } }]);
  const counts = Object.fromEntries(BED_STATUSES.map((status) => [status, 0])) as Record<BedStatus, number>;
  for (const row of rows) counts[row._id] = row.count;
  return counts;
}
