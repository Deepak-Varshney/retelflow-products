import type { Request } from "express";
import type { Types } from "mongoose";
import { can } from "../middleware/auth";
import AttendanceCorrection from "../models/attendanceCorrection.model";
import AttendanceSession from "../models/attendanceSession.model";
import Book from "../models/book.model";
import BookIssue from "../models/bookIssue.model";
import Enquiry, { ENQUIRY_STAGES } from "../models/enquiry.model";
import Enrolment from "../models/enrolment.model";
import Exam from "../models/exam.model";
import Homework from "../models/homework.model";
import Leave from "../models/leave.model";
import Receipt from "../models/receipt.model";
import ReportCard from "../models/reportCard.model";
import Student from "../models/student.model";
import { activeAssignments } from "../services/academics.service";
import { countMarks, emptyCounts, lockPassed, percentOf, sectionDays, studentPercents, type Counts } from "../services/attendance.service";
import { enquiryRows } from "../services/enquiry.service";
import { CARD_ROW, paperItems, publishedExams, reportCardRows, teacherPapers, upcomingPapers } from "../services/exams.service";
import { balances, claimItems, collected, collectionTrend, dueList, pendingClaims, receiptRows, RECEIPT_ROW } from "../services/fees.service";
import { homeworkItems, studentHomeworkFilter, type LeanHomework } from "../services/homework.service";
import { closedReason, getInstitution, yearStart } from "../services/institution.service";
import { studentLeaveItems, type LeanLeave } from "../services/leave.service";
import { issueItems, type LeanIssue } from "../services/library.service";
import { homeNotices } from "../services/notices.service";
import { recordGaps } from "../services/records.service";
import { sectionRefs, studentRefs } from "../services/refs.service";
import { familyStudent, getScope } from "../services/scope.service";
import { staffDay } from "../services/staff.service";
import { studentRows } from "../services/student.service";
import { coverNeeds, dayLessons } from "../services/timetable.service";
import { fail, handle, ok } from "../utils/http";
import { addDays, today } from "../utils/time";
import { eventsBetween } from "./notice.controller";
import { dueRows } from "./payment.controller";

type Id = Types.ObjectId;

const NO_PAGE = "This page is not for your login.";

// GET /home/teacher
export const teacher = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  if (scope.kind !== "TEACHER") return fail(403, NO_PAGE);
  const { staff, classSections } = scope;
  const date = today();
  const [institution, closed, lessons, homework, openExams, leaves, assignments, notices, labels] = await Promise.all([
    getInstitution(org),
    closedReason(org, date),
    dayLessons({ org, date, teacher: staff._id }),
    Homework.find({ org, teacher: staff._id, dueOn: { $lte: date, $gte: addDays(date, -21) } }).sort({ dueOn: -1 }).limit(20).lean<LeanHomework[]>(),
    Exam.distinct("_id", { org, status: "marks_open" }) as unknown as Promise<Id[]>,
    can(req.user, "leaves", "update") && classSections.length
      ? Enrolment.distinct("student", { org, section: { $in: classSections }, status: "active" }).then((students) => Leave.find({ org, kind: "student", status: "pending", student: { $in: students } }).sort({ from: 1 }).limit(20).lean<LeanLeave[]>())
      : [],
    activeAssignments(org, { teacher: staff._id }),
    homeNotices(req),
    sectionRefs(org, classSections),
  ]);
  const daily = institution.attendanceMode === "daily";
  const classTeacherOf = [...labels.values()];
  const tasks = closed ? [] : daily ? classTeacherOf.map((section) => ({ section, period: 0, subject: null })) : lessons.map((l) => ({ section: l.section, period: l.period, subject: l.subject }));
  const [sessions, homeworkRows, papers, studentLeaves] = await Promise.all([
    AttendanceSession.find({ org, date, section: { $in: tasks.map((t) => t.section._id) } }, "section period marks.status").lean(),
    homeworkItems(org, homework),
    teacherPapers(org, staff._id, openExams, "open"),
    studentLeaveItems(org, leaves),
  ]);
  const locked = lockPassed(date, institution.attendanceLockTime);
  ok(res, {
    staff: { _id: staff._id, name: staff.name, staffNo: staff.staffNo },
    date,
    closedReason: closed,
    lessons,
    attendanceTasks: tasks.map((t) => {
      const session = sessions.find((s) => s.section.equals(t.section._id) && s.period === t.period);
      return { ...t, saved: Boolean(session), locked, counts: session ? countMarks(session.marks) : null };
    }),
    homeworkToCheck: homeworkRows
      .filter((h) => h.counts.checked + h.counts.incomplete < h.counts.total)
      .slice(0, 6)
      .map((h) => ({ _id: h._id, title: h.title, section: h.section, dueOn: h.dueOn, done: h.counts.done, total: h.counts.total })),
    marksDue: await paperItems(org, papers),
    studentLeaves,
    classTeacherOf,
    teaches: assignments.map(({ section, subject }) => ({ section, subject })),
    notices,
  });
});

async function learnerHome(req: Request, student: Id) {
  const org = req.orgId;
  const date = today();
  const mayRead = (resource: string) => can(req.user, resource, "read");
  const [institution, refs, closed, sessions, percents, lessons, homeworkFilter, papers, card, owed, notices, events] = await Promise.all([
    getInstitution(org),
    studentRefs(org, [student]),
    closedReason(org, date),
    AttendanceSession.find({ org, date, "marks.student": student }, { takenAt: 1, marks: { $elemMatch: { student } } }).sort({ takenAt: -1 }).limit(1).lean(),
    yearStart(org, date).then((from) => studentPercents(org, [student], from, date)),
    dayLessons({ org, date, student }),
    studentHomeworkFilter(org, student),
    mayRead("exams") ? upcomingPapers(org, student) : [],
    mayRead("exams") ? publishedExams(org).then((exams) => ReportCard.find({ org, student, exam: { $in: exams }, publishedAt: { $ne: null } }, CARD_ROW).sort({ publishedAt: -1 }).limit(1).lean()) : [],
    mayRead("fees") ? balances(org, [student]) : null,
    homeNotices(req),
    eventsBetween(org, date, addDays(date, 45), 5),
  ]);
  const ref = refs.get(String(student));
  if (!ref) return fail(404, "Not found.");
  const homework = homeworkFilter ? await Homework.find({ org, ...homeworkFilter, dueOn: { $gte: date } }).sort({ dueOn: 1 }).limit(8).lean<LeanHomework[]>() : [];
  const balance = owed?.get(String(student));
  const [homeworkRows, latest] = await Promise.all([homeworkItems(org, homework, student), reportCardRows(org, card)]);
  return {
    student: ref,
    date,
    closedReason: closed,
    todayStatus: sessions[0]?.marks[0]?.status ?? null,
    attendancePercent: percents.get(String(student)) ?? null,
    minPercent: institution.minAttendancePercent,
    lessons,
    homework: homeworkRows,
    upcomingPapers: papers.slice(0, 6),
    latestResult: latest[0] ?? null,
    fees: owed ? { balancePaise: balance?.balancePaise ?? 0, overduePaise: balance?.overduePaise ?? 0, nextDueDate: balance?.nextDueDate ?? null } : null,
    notices,
    events,
  };
}

// GET /home/student
export const student = handle(async (req, res) => {
  const scope = await getScope(req);
  if (scope.kind !== "FAMILY" || scope.login !== "student") return fail(403, NO_PAGE);
  ok(res, await learnerHome(req, scope.students[0]));
});

// GET /home/parent
export const parent = handle(async (req, res) => {
  const scope = await getScope(req);
  if (scope.kind !== "FAMILY" || scope.login !== "guardian") return fail(403, NO_PAGE);
  if (!scope.students.length) return ok(res, { children: [], selected: null });
  const chosen = await familyStudent(req, req.query.student);
  const [refs, selected] = await Promise.all([studentRefs(req.orgId, scope.students), learnerHome(req, chosen)]);
  ok(res, { children: scope.students.flatMap((s) => refs.get(String(s)) ?? []), selected });
});

const OPEN_STAGES = ENQUIRY_STAGES.filter((s) => s !== "enrolled" && s !== "lost");
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const addUp = (all: Counts[]) =>
  all.reduce((sum, c) => {
    for (const key of Object.keys(sum) as (keyof Counts)[]) sum[key] += c[key];
    return sum;
  }, emptyCounts());

async function attendanceTrend(org: Id, date: string) {
  const rows = await AttendanceSession.aggregate<{ _id: string; attended: number; total: number }>([
    { $match: { org, date: { $gte: addDays(date, -20), $lte: date } } },
    { $project: { date: 1, total: { $size: "$marks" }, attended: { $size: { $filter: { input: "$marks", cond: { $in: ["$$this.status", ["present", "late"]] } } } } } },
    { $group: { _id: "$date", attended: { $sum: "$attended" }, total: { $sum: "$total" } } },
    { $sort: { _id: 1 } },
  ]);
  return rows.flatMap((r) => (r.total ? [{ date: r._id, percent: percentOf({ present: r.attended, late: 0, total: r.total })! }] : []));
}

const openCovers = async (org: Id, date: string) => (await coverNeeds(org, date)).filter((c) => !c.substitution).length;

// GET /home/principal
export const principal = handle(async (req, res) => {
  const org = req.orgId;
  const date = today();
  const seesMoney = can(req.user, "payments", "read");
  const [closed, sections, staff, coverOpen, staffLeaves, corrections, open, followUpsToday, enrolledThisMonth, trend, events, money, collectionDays] = await Promise.all([
    closedReason(org, date),
    sectionDays(org, date),
    staffDay(org, date),
    openCovers(org, date),
    Leave.countDocuments({ org, kind: "staff", status: "pending" }),
    AttendanceCorrection.countDocuments({ org, status: "pending" }),
    Enquiry.countDocuments({ org, stage: { $in: OPEN_STAGES } }),
    Enquiry.countDocuments({ org, stage: { $in: OPEN_STAGES }, followUpOn: { $ne: null, $lte: date } }),
    Student.countDocuments({ org, admittedOn: { $gte: monthStart(date), $lte: date } }),
    attendanceTrend(org, date),
    eventsBetween(org, date, addDays(date, 30), 6),
    seesMoney ? Promise.all([collected(org, date, date), collected(org, monthStart(date), date), balances(org)]) : null,
    seesMoney ? collectionTrend(org) : [],
  ]);
  const on = (test: (r: (typeof staff.rows)[number]) => boolean) => staff.rows.filter(test).length;
  ok(res, {
    date,
    closedReason: closed,
    students: addUp(sections.map((s) => s.counts)),
    sectionsNotMarked: sections.filter((s) => s.taken < s.expected),
    staff: {
      present: on((r) => r.status === "present" || r.status === "half_day"),
      absent: on((r) => r.status === "absent"),
      leave: on((r) => r.status === "leave" || (!r.status && r.onLeave)),
      notMarked: on((r) => !r.status && !r.onLeave),
      total: staff.rows.length,
    },
    coverOpen,
    approvals: { staffLeaves, corrections },
    money: money && { todayPaise: money[0].totalPaise, monthPaise: money[1].totalPaise, overduePaise: [...money[2].values()].reduce((sum, b) => sum + b.overduePaise, 0) },
    admissions: { open, followUpsToday, enrolledThisMonth },
    attendanceTrend: trend,
    collectionTrend: collectionDays,
    events,
  });
});

// GET /home/office
export const office = handle(async (req, res) => {
  const org = req.orgId;
  const date = today();
  const [followUps, stages, sections, staff, coverOpen, gaps, admitted] = await Promise.all([
    Enquiry.find({ org, stage: { $in: OPEN_STAGES }, followUpOn: { $ne: null, $lte: date } }).sort({ followUpOn: 1, _id: 1 }).limit(20).lean(),
    Enquiry.aggregate<{ _id: string; count: number }>([{ $match: { org } }, { $group: { _id: "$stage", count: { $sum: 1 } } }]),
    sectionDays(org, date),
    staffDay(org, date),
    openCovers(org, date),
    recordGaps(org),
    Student.find({ org, status: "active" }, "gender status").sort({ admittedOn: -1, _id: -1 }).limit(6).lean(),
  ]);
  const [followUpRows, recentAdmissions] = await Promise.all([enquiryRows(org, followUps), studentRows(org, admitted, can(req.user, "fees", "read"))]);
  const countOf = new Map(stages.map((s) => [s._id, s.count]));
  ok(res, {
    date,
    followUps: followUpRows,
    funnel: ENQUIRY_STAGES.map((stage) => ({ stage, count: countOf.get(stage) ?? 0 })),
    sectionsNotMarked: sections.filter((s) => s.taken < s.expected),
    staffNotMarked: staff.rows.filter((r) => !r.status && !r.onLeave).length,
    coverOpen,
    incompleteRecords: gaps.filter((g) => g.missing.length).length,
    recentAdmissions,
  });
});

// GET /home/accounts
export const accounts = handle(async (req, res) => {
  const org = req.orgId;
  const date = today();
  const [day, month, owing, claims, receipts, trend] = await Promise.all([
    collected(org, date, date),
    collected(org, monthStart(date), date),
    dueList(org),
    can(req.user, "claims", "read") ? pendingClaims(org).limit(20).lean() : [],
    Receipt.find({ org, status: { $in: ["posted", "cancelled"] } }, RECEIPT_ROW).sort({ createdAt: -1 }).limit(8).lean(),
    collectionTrend(org),
  ]);
  const [claimRows, recentReceipts, topDues] = await Promise.all([claimItems(org, claims), receiptRows(org, receipts), dueRows(org, owing.slice(0, 6))]);
  ok(res, {
    date,
    todayPaise: day.totalPaise,
    todayByMode: day.byMode,
    monthPaise: month.totalPaise,
    outstandingPaise: owing.reduce((sum, r) => sum + r.balancePaise, 0),
    overduePaise: owing.reduce((sum, r) => sum + r.overduePaise, 0),
    claims: claimRows,
    recentReceipts,
    topDues,
    collectionTrend: trend,
  });
});

// GET /home/library
export const library = handle(async (req, res) => {
  const org = req.orgId;
  const date = today();
  const [[stock], issued, overdue, dueToday] = await Promise.all([
    Book.aggregate<{ titles: number; copies: number }>([{ $match: { org, active: true } }, { $group: { _id: null, titles: { $sum: 1 }, copies: { $sum: "$copies" } } }]),
    BookIssue.countDocuments({ org, status: "issued" }),
    BookIssue.find({ org, status: "issued", dueOn: { $lt: date } }).sort({ dueOn: 1 }).limit(50).lean<LeanIssue[]>(),
    BookIssue.find({ org, status: "issued", dueOn: date }).limit(50).lean<LeanIssue[]>(),
  ]);
  const rows = await issueItems(org, [...overdue, ...dueToday]);
  ok(res, { titles: stock?.titles ?? 0, copies: stock?.copies ?? 0, issued, overdue: rows.slice(0, overdue.length), dueToday: rows.slice(overdue.length) });
});
