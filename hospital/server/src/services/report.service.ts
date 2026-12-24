import type { FilterQuery, Types } from "mongoose";
import { BILL_KINDS, PAYMENT_MODES, type BillKind, type PaymentKind, type PaymentMode, type TaxRate } from "../config/lists";
import Admission, { type IAdmission } from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Batch from "../models/batch.model";
import Bed from "../models/bed.model";
import Bill from "../models/bill.model";
import Patient from "../models/patient.model";
import Payment, { type IPayment } from "../models/payment.model";
import Sale from "../models/sale.model";
import Ward from "../models/ward.model";
import { sum } from "../utils/money";
import { addDays, dayRange, today } from "../utils/time";
import { bedDays } from "./charge.service";
import { doctorNames } from "./clinical.service";
import { batchesByExpiry, expiringRange, lowStock } from "./stock.service";

type Range = { from: string; to: string };

/** The IST day of a moment, inside an aggregation. */
const istDay = (field: string) => ({ $dateToString: { date: field, format: "%Y-%m-%d", timezone: "+05:30" } });

const moments = ({ from, to }: Range) => ({ $gte: dayRange(from).start, $lt: dayRange(to).end });

function eachDay({ from, to }: Range): string[] {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Visits where the patient came. */
export const ARRIVED = ["waiting", "in_consult", "on_hold", "skipped", "done"] as const;

const averageWait = { $avg: { $cond: [{ $and: ["$arrivedAt", "$startedAt"] }, { $divide: [{ $subtract: ["$startedAt", "$arrivedAt"] }, 60_000] }, null] } };

const roundOrNull = (n: number | null | undefined) => (typeof n === "number" ? Math.max(Math.round(n), 0) : null);

const named = (doctors: Awaited<ReturnType<typeof doctorNames>>, id: Types.ObjectId) => ({ _id: String(id), name: doctors.get(String(id))?.name ?? "" });

/** Money that came in and went out. The totals always equal the sum by mode, by user and by day. */
export async function collectionReport(org: Types.ObjectId, range: Range, user?: Types.ObjectId) {
  const match: FilterQuery<IPayment> = { org, status: "posted", at: moments(range), ...(user ? { "by._id": user } : {}) };
  const groups = await Payment.aggregate<{ _id: { mode: PaymentMode; kind: PaymentKind; user: Types.ObjectId; date: string }; name: string; total: number }>([
    { $match: match },
    { $group: { _id: { mode: "$mode", kind: "$kind", user: "$by._id", date: istDay("$at") }, name: { $last: "$by.name" }, total: { $sum: "$amountPaise" } } },
  ]);
  const signed = (g: (typeof groups)[number]) => (g._id.kind === "refund" ? -g.total : g.total);
  const users = new Map<string, { user: { _id: string; name: string }; netPaise: number }>();
  const days = new Map(eachDay(range).map((date) => [date, 0]));
  for (const g of groups) {
    const id = String(g._id.user);
    const row = users.get(id) ?? { user: { _id: id, name: g.name }, netPaise: 0 };
    row.netPaise += signed(g);
    users.set(id, row);
    days.set(g._id.date, (days.get(g._id.date) ?? 0) + signed(g));
  }
  const ofKind = (kind: PaymentKind, mode?: PaymentMode) => sum(groups.filter((g) => g._id.kind === kind && (!mode || g._id.mode === mode)), (g) => g.total);
  return {
    ...range,
    byMode: PAYMENT_MODES.map((mode) => {
      const receivedPaise = ofKind("payment", mode) + ofKind("deposit", mode);
      const refundedPaise = ofKind("refund", mode);
      return { mode, receivedPaise, refundedPaise, netPaise: receivedPaise - refundedPaise };
    }),
    byUser: [...users.values()].sort((a, b) => b.netPaise - a.netPaise),
    byDay: [...days].map(([date, netPaise]) => ({ date, netPaise })),
    receivedPaise: ofKind("payment"),
    depositsPaise: ofKind("deposit"),
    refundedPaise: ofKind("refund"),
    netPaise: sum(groups, signed),
  };
}

export async function revenueReport(org: Types.ObjectId, range: Range) {
  const match = { $match: { org, date: { $gte: range.from, $lte: range.to } } };
  const net = { $subtract: ["$totalPaise", "$creditedPaise"] };
  const [kinds, doctors, visits, tax] = await Promise.all([
    Bill.aggregate<{ _id: BillKind; bills: number; totalPaise: number; creditedPaise: number; duePaise: number }>([
      match,
      {
        $group: {
          _id: "$kind",
          bills: { $sum: { $cond: [{ $eq: ["$status", "issued"] }, 1, 0] } },
          totalPaise: { $sum: "$totalPaise" },
          creditedPaise: { $sum: "$creditedPaise" },
          duePaise: { $sum: { $max: ["$balancePaise", 0] } },
        },
      },
    ]),
    Bill.aggregate<{ _id: Types.ObjectId; netPaise: number }>([match, { $match: { doctor: { $exists: true } } }, { $group: { _id: "$doctor", netPaise: { $sum: net } } }]),
    Appointment.aggregate<{ _id: Types.ObjectId; visits: number }>([match, { $match: { status: "done" } }, { $group: { _id: "$doctor", visits: { $sum: 1 } } }]),
    Bill.aggregate<{ _id: TaxRate; taxablePaise: number; taxPaise: number; sgstPaise: number }>([
      match,
      { $unwind: "$lines" },
      { $project: { rate: "$lines.taxRate", taxable: { $subtract: ["$lines.taxablePaise", "$lines.creditedTaxablePaise"] }, tax: { $subtract: ["$lines.taxPaise", "$lines.creditedTaxPaise"] } } },
      // Halved line by line, the same way as on the bill, so both show the same split.
      { $group: { _id: "$rate", taxablePaise: { $sum: "$taxable" }, taxPaise: { $sum: "$tax" }, sgstPaise: { $sum: { $trunc: { $divide: ["$tax", 2] } } } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const byKind = BILL_KINDS.map((kind) => {
    const row = kinds.find((k) => k._id === kind);
    const totalPaise = row?.totalPaise ?? 0;
    const creditedPaise = row?.creditedPaise ?? 0;
    return { kind, bills: row?.bills ?? 0, totalPaise, creditedPaise, netPaise: totalPaise - creditedPaise };
  });
  const names = await doctorNames(org, [...doctors, ...visits].map((d) => d._id));
  return {
    ...range,
    byKind,
    byDoctor: [...names.values()]
      .map((d) => ({
        doctor: named(names, d._id),
        visits: visits.find((v) => v._id.equals(d._id))?.visits ?? 0,
        netPaise: doctors.find((v) => v._id.equals(d._id))?.netPaise ?? 0,
      }))
      .sort((a, b) => b.netPaise - a.netPaise),
    tax: tax.map((t) => ({ taxRate: t._id, taxablePaise: t.taxablePaise, cgstPaise: t.taxPaise - t.sgstPaise, sgstPaise: t.sgstPaise })),
    netPaise: sum(byKind, (k) => k.netPaise),
    duePaise: sum(kinds, (k) => k.duePaise),
  };
}

export async function visitsByDay(org: Types.ObjectId, range: Range) {
  const rows = await Appointment.aggregate<{ _id: string; visits: number; noShows: number }>([
    { $match: { org, date: { $gte: range.from, $lte: range.to } } },
    { $group: { _id: "$date", visits: { $sum: { $cond: [{ $in: ["$status", [...ARRIVED]] }, 1, 0] } }, noShows: { $sum: { $cond: [{ $eq: ["$status", "no_show"] }, 1, 0] } } } },
  ]);
  const found = new Map(rows.map((r) => [r._id, r]));
  return eachDay(range).map((date) => ({ date, visits: found.get(date)?.visits ?? 0, noShows: found.get(date)?.noShows ?? 0 }));
}

export async function opdReport(org: Types.ObjectId, range: Range) {
  const [days, registered, doctors] = await Promise.all([
    visitsByDay(org, range),
    Patient.aggregate<{ _id: string; count: number }>([{ $match: { org, createdAt: moments(range) } }, { $group: { _id: istDay("$createdAt"), count: { $sum: 1 } } }]),
    Appointment.aggregate<{ _id: Types.ObjectId; visits: number; walkIns: number; followUps: number; noShows: number; wait: number | null }>([
      { $match: { org, date: { $gte: range.from, $lte: range.to }, status: { $in: [...ARRIVED, "no_show"] } } },
      { $addFields: { came: { $ne: ["$status", "no_show"] } } },
      {
        $group: {
          _id: "$doctor",
          visits: { $sum: { $cond: ["$came", 1, 0] } },
          walkIns: { $sum: { $cond: [{ $and: ["$came", "$walkIn"] }, 1, 0] } },
          followUps: { $sum: { $cond: [{ $and: ["$came", "$isFollowUp"] }, 1, 0] } },
          noShows: { $sum: { $cond: ["$came", 0, 1] } },
          wait: averageWait,
        },
      },
    ]),
  ]);
  const fresh = new Map(registered.map((r) => [r._id, r.count]));
  const names = await doctorNames(org, doctors.map((d) => d._id));
  return {
    ...range,
    byDay: days.map((d) => ({ ...d, newPatients: fresh.get(d.date) ?? 0 })),
    byDoctor: doctors
      .map((d) => ({ doctor: named(names, d._id), visits: d.visits, walkIns: d.walkIns, followUps: d.followUps, noShows: d.noShows, averageWaitMinutes: roundOrNull(d.wait) }))
      .sort((a, b) => b.visits - a.visits),
  };
}

/** Bed use by day and ward. A bed counts for a day when a patient held it at the end of that day, as on the bill. */
export async function occupancyReport(org: Types.ObjectId, range: Range) {
  const until = range.to > today() ? today() : range.to;
  const [wards, beds, stays, admissions] = await Promise.all([
    Ward.find({ org, active: true }).sort({ name: 1 }).lean(),
    Bed.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { org } }, { $group: { _id: "$ward", count: { $sum: 1 } } }]),
    Admission.find({ org, admittedAt: { $lt: dayRange(range.to).end }, $or: [{ dischargedAt: { $exists: false } }, { dischargedAt: { $gte: dayRange(range.from).start } }] })
      .select("stays admittedAt dischargedAt status")
      .lean(),
    Admission.countDocuments({ org, admittedAt: moments(range) }),
  ]);
  const byDate = new Map(eachDay({ from: range.from, to: until }).map((date) => [date, 0]));
  const byWard = new Map<string, number>();
  const count = (a: Pick<IAdmission, "stays" | "admittedAt" | "dischargedAt">) => bedDays({ ...a, status: a.dischargedAt ? "discharged" : "admitted" }, false);
  for (const stay of stays)
    for (const day of count(stay)) {
      if (!byDate.has(day.date)) continue;
      byDate.set(day.date, byDate.get(day.date)! + 1);
      byWard.set(String(day.wardId), (byWard.get(String(day.wardId)) ?? 0) + 1);
    }
  const bedsOf = new Map(beds.map((b) => [String(b._id), b.count]));
  const totalBeds = sum(wards, (w) => bedsOf.get(String(w._id)) ?? 0);
  const left = stays.filter((s) => s.dischargedAt && s.dischargedAt < dayRange(range.to).end);
  return {
    ...range,
    byDay: [...byDate].map(([date, occupied]) => ({ date, occupied, beds: totalBeds })),
    byWard: wards.map((w) => {
      const bedDaysUsed = byWard.get(String(w._id)) ?? 0;
      const available = (bedsOf.get(String(w._id)) ?? 0) * byDate.size;
      return { ward: { _id: String(w._id), name: w.name }, bedDays: bedDaysUsed, availableBedDays: available, percent: available ? Math.round((bedDaysUsed * 100) / available) : 0 };
    }),
    admissions,
    discharges: left.length,
    averageStayDays: left.length ? Math.round((sum(left, (s) => count(s).length) / left.length) * 10) / 10 : null,
  };
}

export async function stockReport(org: Types.ObjectId, alertDays: number) {
  const value = (field: string) => ({ $sum: { $divide: [{ $multiply: ["$qtyUnits", field] }, "$unitsPerPack"] } });
  const [totals, expired, expiring, low] = await Promise.all([
    Batch.aggregate<{ cost: number; mrp: number }>([{ $match: { org, qtyUnits: { $gt: 0 }, expiry: { $gte: today() } } }, { $group: { _id: null, cost: value("$packCostPaise"), mrp: value("$packMrpPaise") } }]),
    batchesByExpiry(org, { $lt: today() }, 500),
    batchesByExpiry(org, expiringRange(alertDays), 500),
    lowStock(org, 500),
  ]);
  return { stockCostPaise: Math.round(totals[0]?.cost ?? 0), stockMrpPaise: Math.round(totals[0]?.mrp ?? 0), expired, expiring, low };
}

/** The Schedule H1 register: every H1 line sold, newest first. */
export async function h1Register(org: Types.ObjectId, range: Range, { skip, limit }: { skip: number; limit: number }) {
  const [result] = await Sale.aggregate<{ items: Record<string, unknown>[]; count: { n: number }[] }>([
    { $match: { org, state: "posted", createdAt: moments(range), "lines.schedule": "H1" } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $unwind: "$lines" },
    { $match: { "lines.schedule": "H1" } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              at: "$createdAt",
              saleNo: 1,
              patientName: "$customerName",
              prescriberName: 1,
              prescriberAddress: 1,
              medicine: "$lines.name",
              batchNo: "$lines.batchNo",
              units: "$lines.units",
            },
          },
        ],
        count: [{ $count: "n" }],
      },
    },
  ]);
  return { items: result?.items ?? [], total: result?.count[0]?.n ?? 0 };
}

/** Today's queue in numbers, per doctor. */
export async function doctorsToday(org: Types.ObjectId) {
  const rows = await Appointment.aggregate<{ _id: Types.ObjectId; waiting: number; done: number; wait: number | null }>([
    { $match: { org, date: today(), status: { $nin: ["cancelled", "no_show"] } } },
    {
      $group: {
        _id: "$doctor",
        waiting: { $sum: { $cond: [{ $eq: ["$status", "waiting"] }, 1, 0] } },
        done: { $sum: { $cond: [{ $eq: ["$status", "done"] }, 1, 0] } },
        wait: averageWait,
      },
    },
  ]);
  const names = await doctorNames(org, rows.map((r) => r._id));
  return rows.map((r) => ({ doctor: named(names, r._id), waiting: r.waiting, done: r.done, averageWaitMinutes: roundOrNull(r.wait) })).sort((a, b) => a.doctor.name.localeCompare(b.doctor.name));
}
