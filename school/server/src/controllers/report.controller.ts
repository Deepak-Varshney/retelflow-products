import type { Request } from "express";
import type { Types } from "mongoose";
import AttendanceSession from "../models/attendanceSession.model";
import Enquiry, { ENQUIRY_STAGES, type IEnquiry } from "../models/enquiry.model";
import Enrolment from "../models/enrolment.model";
import Exam from "../models/exam.model";
import GradingScale from "../models/gradingScale.model";
import Invoice from "../models/invoice.model";
import Receipt from "../models/receipt.model";
import ReportCard from "../models/reportCard.model";
import { sectionItems } from "../services/academics.service";
import { percentOf, studentCounts } from "../services/attendance.service";
import { balanceOf, collected, receiptRows, RECEIPT_ROW, unpaidInvoices } from "../services/fees.service";
import { round2 } from "../services/grading.service";
import { activeYear, getInstitution } from "../services/institution.service";
import { recordGaps } from "../services/records.service";
import { sectionRefs, studentRefs } from "../services/refs.service";
import { calendarDay, fail, handle, objectId, ok } from "../utils/http";
import { dayRange, daysBetween, today } from "../utils/time";

type Id = Types.ObjectId;

/** Report dates, this month by default and at most a year apart. */
function range(req: Request) {
  const to = req.query.to ? calendarDay(req.query.to, "End date") : today();
  const from = req.query.from ? calendarDay(req.query.from, "Start date") : `${to.slice(0, 7)}-01`;
  if (from > to) fail(400, "The start date cannot be after the end date.");
  if (daysBetween(from, to) > 366) fail(400, "Choose at most one year.");
  return { from, to };
}

const byLabel = (a: { section: { label: string } }, b: { section: { label: string } }) => a.section.label.localeCompare(b.section.label, "en", { numeric: true });

// GET /reports/attendance
export const attendance = handle(async (req, res) => {
  const org = req.orgId;
  const { from, to } = range(req);
  const [institution, sections] = await Promise.all([getInstitution(org), sectionItems(org, { status: "active" })]);
  const ids = sections.map((s) => s._id);
  const enrolments = await Enrolment.find({ org, section: { $in: ids }, status: "active" }, "student section").lean();
  const [counts, tallies] = await Promise.all([
    studentCounts(org, enrolments.map((e) => e.student), from, to),
    AttendanceSession.aggregate<{ _id: Id; attended: number; total: number }>([
      { $match: { org, section: { $in: ids }, date: { $gte: from, $lte: to } } },
      { $project: { section: 1, total: { $size: "$marks" }, attended: { $size: { $filter: { input: "$marks", cond: { $in: ["$$this.status", ["present", "late"]] } } } } } },
      { $group: { _id: "$section", attended: { $sum: "$attended" }, total: { $sum: "$total" } } },
    ]),
  ]);
  const min = institution.minAttendancePercent;
  const short = enrolments.flatMap((e) => {
    const c = counts.get(String(e.student));
    const percent = c ? percentOf(c) : null;
    return c && percent !== null && percent < min ? [{ id: e.student, section: e.section, percent, attended: c.present + c.late, total: c.total }] : [];
  });
  const refs = await studentRefs(org, short.map((s) => s.id));
  const tally = new Map(tallies.map((t) => [String(t._id), t]));
  ok(res, {
    from,
    to,
    minPercent: min,
    bySection: sections.map((s) => {
      const t = tally.get(String(s._id));
      return { section: { _id: s._id, label: s.label }, percent: t ? percentOf({ present: t.attended, late: 0, total: t.total }) : null, belowMin: short.filter((x) => x.section.equals(s._id)).length, strength: s.strength };
    }),
    shortage: short.sort((a, b) => a.percent - b.percent).map(({ id, percent, attended, total }) => ({ student: refs.get(String(id))!, percent, attended, total })),
  });
});

// GET /reports/collection
export const collection = handle(async (req, res) => {
  const org = req.orgId;
  const { from, to } = range(req);
  const filter = { org, status: "posted" as const, paidOn: { $gte: from, $lte: to } };
  const [sums, receipts] = await Promise.all([collected(org, from, to), Receipt.find(filter, `${RECEIPT_ROW} allocations.principalPaise allocations.lateFeePaise`).sort({ paidOn: 1, _id: 1 }).lean()]);
  const split = receipts.flatMap((r) => r.allocations);
  ok(res, {
    from,
    to,
    totalPaise: sums.totalPaise,
    principalPaise: split.reduce((sum, a) => sum + a.principalPaise, 0),
    lateFeePaise: split.reduce((sum, a) => sum + a.lateFeePaise, 0),
    count: sums.count,
    byMode: sums.byMode,
    byDay: sums.byDay,
    receipts: await receiptRows(org, receipts),
  });
});

const BUCKETS = ["not_due", "1_30", "31_60", "61_90", "over_90"] as const;
const bucketOf = (days: number): (typeof BUCKETS)[number] => (days <= 0 ? "not_due" : days <= 30 ? "1_30" : days <= 60 ? "31_60" : days <= 90 ? "61_90" : "over_90");

// GET /reports/dues
export const dues = handle(async (req, res) => {
  const org = req.orgId;
  const day = today();
  const [institution, year, invoices, billed] = await Promise.all([
    getInstitution(org),
    activeYear(org),
    unpaidInvoices(org),
    Invoice.aggregate<{ _id: { section: Id; year: Id }; billedPaise: number; paidPaise: number }>([
      { $match: { org, state: "open" } },
      { $group: { _id: { section: "$section", year: "$year" }, billedPaise: { $sum: "$netPaise" }, paidPaise: { $sum: "$paidPaise" } } },
    ]),
  ]);
  const ageing = new Map(BUCKETS.map((b) => [b, { amountPaise: 0, students: new Set<string>() }]));
  const owed = new Map<string, number>();
  let outstandingPaise = 0;
  let overduePaise = 0;
  for (const invoice of invoices) {
    const amount = balanceOf(invoice, institution.lateFee, day);
    const late = daysBetween(invoice.dueDate, day);
    const bucket = ageing.get(bucketOf(late))!;
    bucket.amountPaise += amount;
    bucket.students.add(String(invoice.student));
    outstandingPaise += amount;
    if (late > 0) overduePaise += amount;
    owed.set(String(invoice.section), (owed.get(String(invoice.section)) ?? 0) + amount);
  }
  // This year's sections, plus any older one that still has money to collect.
  const shown = billed.filter((b) => String(b._id.year) === String(year?._id) || owed.get(String(b._id.section)));
  const labels = await sectionRefs(org, shown.map((b) => b._id.section));
  ok(res, {
    outstandingPaise,
    overduePaise,
    ageing: [...ageing].map(([bucket, b]) => ({ bucket, amountPaise: b.amountPaise, students: b.students.size })),
    bySection: shown
      .flatMap((b) => {
        const section = labels.get(String(b._id.section));
        return section ? [{ section, billedPaise: b.billedPaise, paidPaise: b.paidPaise, balancePaise: owed.get(String(section._id)) ?? 0 }] : [];
      })
      .sort(byLabel),
  });
});

const mean = (values: number[]) => (values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null);

// GET /reports/results
export const results = handle(async (req, res) => {
  const org = req.orgId;
  const exam = await Exam.findOne({ _id: objectId(req.query.exam, "Exam"), org }, "name status scale").lean();
  if (!exam) return fail(404, "Not found.");
  if (exam.status !== "published") fail(409, "Publish this exam to see its report.");
  const [scale, cards] = await Promise.all([
    GradingScale.findOne({ _id: exam.scale, org }).lean(),
    ReportCard.find({ org, exam: exam._id, publishedAt: { $ne: null } }, "section percent grade result lines.subject lines.percent lines.passed lines.state").lean(),
  ]);
  const labels = await sectionRefs(org, cards.map((c) => c.section));
  const appeared = cards.filter((c) => c.lines.some((l) => l.state === "scored"));
  const subjects = new Map<string, { percents: number[]; belowPass: number }>();
  for (const line of appeared.flatMap((c) => c.lines)) {
    if (line.percent === null) continue;
    const row = subjects.get(line.subject) ?? { percents: [], belowPass: 0 };
    row.percents.push(line.percent);
    if (!line.passed) row.belowPass++;
    subjects.set(line.subject, row);
  }
  const grades = [...new Set([...[...(scale?.bands ?? [])].sort((a, b) => b.minPercent - a.minPercent).map((b) => b.grade), ...appeared.map((c) => c.grade)])].filter(Boolean);
  ok(res, {
    exam: { _id: exam._id, name: exam.name },
    sections: [...labels.values()]
      .map((section) => {
        const mine = appeared.filter((c) => c.section.equals(section._id));
        return { section, appeared: mine.length, passed: mine.filter((c) => c.result === "pass").length, averagePercent: mean(mine.flatMap((c) => c.percent ?? [])) };
      })
      .sort(byLabel),
    subjects: [...subjects].map(([subject, s]) => ({ subject, averagePercent: mean(s.percents), highestPercent: Math.max(...s.percents), belowPass: s.belowPass })).sort((a, b) => a.subject.localeCompare(b.subject)),
    grades: grades.map((grade) => ({ grade, count: appeared.filter((c) => c.grade === grade).length })),
  });
});

// GET /reports/admissions
export const admissions = handle(async (req, res) => {
  const { from, to } = range(req);
  const match = { $match: { org: req.orgId, createdAt: { $gte: dayRange(from).start, $lt: dayRange(to).end } } };
  const [stages, sources, lost] = await Promise.all([
    Enquiry.aggregate<{ _id: string; count: number }>([match, { $group: { _id: "$stage", count: { $sum: 1 } } }]),
    Enquiry.aggregate<{ _id: IEnquiry["source"]; enquiries: number; enrolled: number }>([
      match,
      { $group: { _id: "$source", enquiries: { $sum: 1 }, enrolled: { $sum: { $cond: [{ $eq: ["$stage", "enrolled"] }, 1, 0] } } } },
      { $sort: { enquiries: -1 } },
    ]),
    Enquiry.aggregate<{ _id: string; count: number }>([match, { $match: { stage: "lost" } }, { $group: { _id: "$lostReason", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
  ]);
  const countOf = new Map(stages.map((s) => [s._id, s.count]));
  ok(res, {
    from,
    to,
    stages: ENQUIRY_STAGES.map((stage) => ({ stage, count: countOf.get(stage) ?? 0 })),
    sources: sources.map(({ _id, ...s }) => ({ source: _id, ...s })),
    lostReasons: lost.map((l) => ({ reason: l._id || "Not recorded", count: l.count })),
  });
});

// GET /reports/records
export const records = handle(async (req, res) => {
  const gaps = await recordGaps(req.orgId);
  const incomplete = gaps.filter((g) => g.missing.length);
  const refs = await studentRefs(req.orgId, incomplete.map((g) => g.student));
  ok(res, {
    total: gaps.length,
    complete: gaps.length - incomplete.length,
    rows: incomplete.map((g) => ({ student: refs.get(String(g.student))!, missing: g.missing, apaarConsent: g.apaarConsent, dataConsent: g.dataConsent })),
  });
});
