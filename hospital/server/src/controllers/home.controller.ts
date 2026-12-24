import type { Types } from "mongoose";
import { LAB_ORDER_STATUSES, type LabOrderStatus } from "../config/lists";
import Admission from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Batch from "../models/batch.model";
import Bill from "../models/bill.model";
import Charge from "../models/charge.model";
import Consultation from "../models/consultation.model";
import Dose from "../models/dose.model";
import LabOrder from "../models/labOrder.model";
import MedicationOrder from "../models/medicationOrder.model";
import Payment from "../models/payment.model";
import Sale from "../models/sale.model";
import Ward from "../models/ward.model";
import { can } from "../middleware/auth";
import { admissionRows, bedCounts, doseSlots, roundCards } from "../services/admission.service";
import { billRows } from "../services/bill.service";
import { prescriptionsToDispense } from "../services/dispense.service";
import { labOrderViews } from "../services/lab.service";
import { patientBands } from "../services/patient.service";
import { paymentViews } from "../services/payment.view";
import { appointmentRows, byQueue, followUpsDue, queueBoard } from "../services/queue.service";
import { ARRIVED, collectionReport, doctorsToday, visitsByDay } from "../services/report.service";
import { linkedDoctor, scopeFilter } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { batchesByExpiry, expiringRange, lowStock, stockFilter } from "../services/stock.service";
import Medicine from "../models/medicine.model";
import { fail, handle, objectId, ok } from "../utils/http";
import { momentOf } from "../utils/input";
import { sum } from "../utils/money";
import { addDays, dayRange, today } from "../utils/time";

const dayMoments = (date: string) => ({ $gte: dayRange(date).start, $lt: dayRange(date).end });

/** Drafts the doctor started writing and still has to sign. */
const WRITTEN = [
  ...["complaint", "history", "examination", "advice"].map((field) => ({ [field]: { $nin: ["", null] } })),
  { "diagnoses.0": { $exists: true } },
  { "items.0": { $exists: true } },
];

export const doctor = handle(async (req, res) => {
  const { orgId: org } = req;
  const me = await linkedDoctor(req);
  if (!me) return fail(403, "Your login is not linked to a doctor profile. Ask your admin.");
  const date = today();
  const [board, inpatients, unseen, written] = await Promise.all([
    queueBoard(req, date, me),
    Admission.find({ org, status: { $ne: "discharged" }, $or: [{ doctor: me }, { coDoctors: me }] }).sort({ admittedAt: 1 }).lean(),
    LabOrder.find({ org, doctor: me, seenAt: { $exists: false }, status: { $in: ["resulted", "verified"] } }).sort({ hasCritical: -1, createdAt: -1 }).limit(30).lean(),
    Consultation.find({ org, doctor: me, status: "draft", $or: WRITTEN }).sort({ date: -1 }).limit(100).select("appointment patient date").lean(),
  ]);
  const onHold = await Appointment.distinct("_id", { org, _id: { $in: written.filter((c) => c.date === date).map((c) => c.appointment) }, status: "on_hold" });
  const held = new Set(onHold.map(String));
  const drafts = written.filter((c) => c.date < date || held.has(String(c.appointment))).slice(0, 30);
  const [rounds, unseenResults, bands] = await Promise.all([roundCards(req, inpatients), labOrderViews(req, unseen), patientBands(req, drafts.map((d) => d.patient))]);
  ok(res, { queue: board.doctors[0], rounds, unseenResults, drafts: drafts.map((d) => ({ appointment: d.appointment, patient: bands.get(String(d.patient)) ?? null, date: d.date })) });
});

/** Doses from before midnight stay on the list for this long. */
const LATE_HOURS = 6;

export const nurse = handle(async (req, res) => {
  const { orgId: org } = req;
  const date = today();
  const wards = await Ward.find({ org, active: true }).sort({ name: 1 }).select("name nurses").lean();
  const own = wards.filter((w) => w.nurses.some((id) => id.equals(req.user._id)));
  let chosen = own.length ? own : wards;
  if (req.query.ward === "all") chosen = wards;
  else if (req.query.ward) {
    const id = objectId(req.query.ward, "Ward");
    chosen = wards.filter((w) => w._id.equals(id));
    if (!chosen.length) fail(404, "This record was not found.");
  }
  // Doctors may read doses too, so the page is held to the patients in scope.
  const scope = await scopeFilter(req);
  const [admissions, visits] = await Promise.all([
    Admission.find({ org, ...scope, status: { $ne: "discharged" }, ward: { $in: chosen.map((w) => w._id) } }).lean(),
    Appointment.find({ org, ...scope, date, status: { $in: ["waiting", "in_consult", "on_hold"] } }).lean(),
  ]);
  const ids = admissions.map((a) => a._id);
  const yesterday = addDays(date, -1);
  const [rounds, orders, doses, rows] = await Promise.all([
    roundCards(req, admissions),
    MedicationOrder.find({ org, admission: { $in: ids }, status: "active" }).lean(),
    Dose.find({ org, admission: { $in: ids }, date: { $in: [yesterday, date] }, voided: { $exists: false } }).lean(),
    appointmentRows(req, visits.sort(byQueue)),
  ]);
  const byAdmission = new Map(rounds.map((r) => [r.admission._id, r.admission]));
  const cutoff = Date.now() - LATE_HOURS * 3_600_000;
  const slots = [...doseSlots(orders, yesterday, doses).filter((s) => s.time && momentOf(yesterday, s.time).getTime() >= cutoff), ...doseSlots(orders, date, doses)];
  const waiting = slots.filter((s) => s.state === "due" || s.state === "overdue");
  const bySlotTime = (s: (typeof slots)[number]) => `${s.date} ${s.time}`;
  waiting.sort((a, b) => Number(b.state === "overdue") - Number(a.state === "overdue") || bySlotTime(a).localeCompare(bySlotTime(b)));
  rounds.sort((a, b) => b.overdueDoses - a.overdueDoses || b.dueDoses - a.dueDoses || a.admission.bed.label.localeCompare(b.admission.bed.label));
  ok(res, {
    wards: wards.map((w) => ({ _id: w._id, name: w.name })),
    rounds,
    dueNow: waiting.flatMap((slot) => {
      const admission = byAdmission.get(slot.order.admission);
      return admission ? [{ ...slot, admission }] : [];
    }),
    vitalsWaiting: rows.filter((row) => !row.hasVitals),
  });
});

const readyFilter = (org: Types.ObjectId) => ({ org, status: "discharge_ready" as const });

export const reception = handle(async (req, res) => {
  const { orgId: org } = req;
  const date = today();
  const [board, beds, followUps, ready] = await Promise.all([
    queueBoard(req, date),
    bedCounts(org),
    followUpsDue(req, date, addDays(date, 2)),
    Admission.find(readyFilter(org)).sort({ admittedAt: 1 }).limit(100).lean(),
  ]);
  ok(res, { board, beds, followUps, readyToDischarge: await admissionRows(req, ready) });
});

export const billing = handle(async (req, res) => {
  const { orgId: org } = req;
  const date = today();
  const [collections, open, due, ready, pending] = await Promise.all([
    collectionReport(org, { from: date, to: date }, can(req.user, "reports", "read") ? undefined : req.user._id),
    Charge.aggregate<{ _id: Types.ObjectId; chargeCount: number; totalPaise: number }>([
      { $match: { org, status: "open", admission: { $exists: false } } },
      { $group: { _id: "$patient", chargeCount: { $sum: 1 }, totalPaise: { $sum: "$totalPaise" }, latest: { $max: "$createdAt" } } },
      { $sort: { latest: -1 } },
      { $limit: 50 },
    ]),
    Bill.find({ org, status: "issued", balancePaise: { $gt: 0 } }).sort({ date: -1, _id: -1 }).limit(50).lean(),
    Admission.find({ ...readyFilter(org), finalBill: { $exists: false } }).sort({ admittedAt: 1 }).limit(50).lean(),
    Payment.find({ org, status: "pending" }).sort({ at: -1 }).limit(50).lean(),
  ]);
  const [bands, dueBills, readyToBill, pendingPayments] = await Promise.all([
    patientBands(req, open.map((o) => o._id)),
    billRows(req, due),
    admissionRows(req, ready),
    paymentViews(org, pending),
  ]);
  ok(res, {
    collections,
    openPatients: open.flatMap((o) => {
      const patient = bands.get(String(o._id));
      return patient ? [{ patient, chargeCount: o.chargeCount, totalPaise: o.totalPaise }] : [];
    }),
    dueBills,
    readyToBill,
    pendingPayments,
  });
});

export const pharmacy = handle(async (req, res) => {
  const { orgId: org } = req;
  const date = today();
  const { expiryAlertDays } = await hospitalSettings(org);
  const [prescriptions, sales, low, expiring] = await Promise.all([
    prescriptionsToDispense(req, { date }),
    Sale.aggregate<{ total: number; count: number }>([{ $match: { org, state: "posted", createdAt: dayMoments(date) } }, { $group: { _id: null, total: { $sum: "$totalPaise" }, count: { $sum: 1 } } }]),
    lowStock(org, 20),
    batchesByExpiry(org, expiringRange(expiryAlertDays), 20),
  ]);
  ok(res, {
    prescriptions: prescriptions.sort((a, b) => Number(a.dispensed) - Number(b.dispensed)),
    salesTodayPaise: sales[0]?.total ?? 0,
    salesTodayCount: sales[0]?.count ?? 0,
    low,
    expiring,
  });
});

export const lab = handle(async (req, res) => {
  const { orgId: org } = req;
  // Doctors and nurses may read results too, but only of their own patients.
  const scope = await scopeFilter(req);
  const queue = (status: LabOrderStatus) => LabOrder.find({ org, ...scope, status }).sort({ hasCritical: -1, priority: -1, createdAt: 1 }).limit(50).lean();
  const [waiting, finished, collect, result, verify] = await Promise.all([
    LabOrder.aggregate<{ _id: LabOrderStatus; count: number }>([{ $match: { org, ...scope, status: { $in: ["ordered", "collected", "resulted"] } } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    LabOrder.aggregate<{ _id: LabOrderStatus; count: number }>([
      { $match: { org, ...scope, status: { $in: ["verified", "cancelled"] }, updatedAt: dayMoments(today()) } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    queue("ordered"),
    queue("collected"),
    queue("resulted"),
  ]);
  const counts = Object.fromEntries(LAB_ORDER_STATUSES.map((status) => [status, 0])) as Record<LabOrderStatus, number>;
  for (const row of [...waiting, ...finished]) counts[row._id] = row.count;
  const views = await labOrderViews(req, [...collect, ...result, ...verify]);
  const having = (status: LabOrderStatus) => views.filter((v) => v.status === status);
  ok(res, { counts, toCollect: having("ordered"), toResult: having("collected"), toVerify: having("resulted") });
});

export const admin = handle(async (req, res) => {
  const { orgId: org } = req;
  const date = today();
  const range = { from: addDays(date, -13), to: date };
  const [opd, admitted, discharged, money, due, beds, visits, doctors, refunds, pending, waitingDischarge, low, expired, unverified] = await Promise.all([
    Appointment.countDocuments({ org, date, status: { $in: [...ARRIVED] } }),
    Admission.countDocuments({ org, admittedAt: dayMoments(date) }),
    Admission.countDocuments({ org, dischargedAt: dayMoments(date) }),
    collectionReport(org, range),
    Bill.aggregate<{ total: number; count: number }>([{ $match: { org, status: "issued", balancePaise: { $gt: 0 } } }, { $group: { _id: null, total: { $sum: "$balancePaise" }, count: { $sum: 1 } } }]),
    bedCounts(org),
    visitsByDay(org, range),
    doctorsToday(org),
    Bill.countDocuments({ org, balancePaise: { $lt: 0 } }),
    Payment.countDocuments({ org, status: "pending" }),
    Admission.countDocuments(readyFilter(org)),
    stockFilter(org, "low", 0).then((filter) => Medicine.countDocuments({ org, active: true, ...filter })),
    Batch.countDocuments({ org, qtyUnits: { $gt: 0 }, expiry: { $lt: date } }),
    LabOrder.countDocuments({ org, status: "resulted" }),
  ]);
  ok(res, {
    today: { opd, admitted, discharged, netCollectedPaise: money.byDay.at(-1)?.netPaise ?? 0, duePaise: sum(due, (d) => d.total) },
    beds,
    collectionTrend: money.byDay,
    opdTrend: visits.map(({ date: day, visits: count }) => ({ date: day, visits: count })),
    doctorsToday: doctors,
    attention: [
      { label: "Bills with money due", count: due[0]?.count ?? 0, href: "/billing" },
      { label: "Bills waiting for a refund", count: refunds, href: "/bills?state=refund_due" },
      { label: "Payments that need a check", count: pending, href: "/payments?status=pending" },
      { label: "Patients ready to leave", count: waitingDischarge, href: "/admissions?status=discharge_ready" },
      { label: "Lab reports to verify", count: unverified, href: "/lab/orders?status=resulted" },
      { label: "Medicines running low", count: low, href: "/pharmacy/stock?filter=low" },
      { label: "Expired batches in stock", count: expired, href: "/pharmacy/stock?filter=expired" },
    ].filter((a) => a.count > 0),
  });
});
