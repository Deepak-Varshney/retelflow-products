import "dotenv/config";
import mongoose, { type Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import "../models/activityLog.model";
import AttendanceCorrection from "../models/attendanceCorrection.model";
import AttendanceSession from "../models/attendanceSession.model";
import Book from "../models/book.model";
import BookIssue from "../models/bookIssue.model";
import CalendarEvent from "../models/calendarEvent.model";
import Certificate, { type CertificateKind } from "../models/certificate.model";
import Concession from "../models/concession.model";
import Counter from "../models/counter.model";
import Enquiry, { type IEnquiry } from "../models/enquiry.model";
import Enrolment from "../models/enrolment.model";
import Exam from "../models/exam.model";
import ExamPaper from "../models/examPaper.model";
import FeeHead from "../models/feeHead.model";
import FeeStructure from "../models/feeStructure.model";
import GradingScale from "../models/gradingScale.model";
import Guardian from "../models/guardian.model";
import Homework from "../models/homework.model";
import HomeworkStatus from "../models/homeworkStatus.model";
import Institution from "../models/institution.model";
import Invoice from "../models/invoice.model";
import Leave from "../models/leave.model";
import Level from "../models/level.model";
import "../models/loginHistory.model";
import Mark from "../models/mark.model";
import "../models/message.model";
import Notice from "../models/notice.model";
import NoticeRead from "../models/noticeRead.model";
import "../models/notification.model";
import Org from "../models/org.model";
import PaymentClaim from "../models/paymentClaim.model";
import Programme from "../models/programme.model";
import Receipt, { type PaymentMode } from "../models/receipt.model";
import ReportCard from "../models/reportCard.model";
import Section from "../models/section.model";
import Session from "../models/session.model";
import Staff from "../models/staff.model";
import StaffAttendance from "../models/staffAttendance.model";
import Student, { DEFAULT_DOCUMENTS } from "../models/student.model";
import Subject from "../models/subject.model";
import Substitution from "../models/substitution.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import TimetableEntry from "../models/timetableEntry.model";
import TransportRoute from "../models/transportRoute.model";
import User from "../models/user.model";
import { billInstallment } from "../services/billing.service";
import { addPapers, buildReportCards, type LeanExam } from "../services/exams.service";
import { balanceOf, type LateFeeRule, type LeanInvoice } from "../services/fees.service";
import { closedDays, schoolWeekday } from "../services/institution.service";
import { documentNumbers } from "../services/numbers.service";
import { allocate } from "../services/receipts.service";
import { ensureRoles } from "../services/role.service";
import { addDays, financialYear, today } from "../utils/time";
import { at, BLOOD_GROUPS, BOOKS, BOYS, buildTimetable, FATHERS, GIRLS, id, markDay, MOTHERS, pad, scoreFor, seededRandom, SURNAMES, type Lesson, type Random } from "./demo-kit";
import { assertLocalDatabase } from "./local-only";

type Id = Types.ObjectId;

const SCHOOL = "aravali-vidya-school-demo";
const COLLEGE = "aravali-degree-college-demo";
const DAY = today();
const YEAR = financialYear(DAY);
const START = Number(YEAR.slice(0, 4));
const yearDates = (start: number) => ({ name: `${start}-${pad((start + 1) % 100)}`, startDate: `${start}-04-01`, endDate: `${start + 1}-03-31` });
const RUPEE = 100;

let password = "";
let phones = 0;
/** Unused numbers in the 90000 0xxxx block. */
const phone = () => `900000${pad(++phones, 4)}`;
let references = 0;
const utr = () => `6${pad(++references * 7919, 11)}`;

/** Removes the two demo organisations of an earlier run and nothing else. */
async function removeOldDemo() {
  const orgs = await Org.distinct("_id", { slug: { $in: [SCHOOL, COLLEGE] } });
  if (!orgs.length) return;
  await Session.deleteMany({ user: { $in: await User.distinct("_id", { org: { $in: orgs } }) } });
  for (const model of Object.values(mongoose.models)) if (model.schema.path("org")) await model.deleteMany({ org: { $in: orgs } });
  await Org.deleteMany({ _id: { $in: orgs } });
}

const setCounter = (org: Id, key: string, value: number) => Counter.updateOne({ org, key }, { value }, { upsert: true });

type Roles = Awaited<ReturnType<typeof ensureRoles>>;
const logins: { org: string; role: string; email: string }[] = [];

async function addLogin(org: { _id: Id; name: string }, roles: Roles, roleKey: string, name: string, email: string, linkedTo: Id | null = null, title?: string) {
  const user = await User.create({ org: org._id, name, email, password, role: roles[roleKey]._id, linkedTo, title });
  logins.push({ org: org.name, role: roles[roleKey].name, email });
  return user._id;
}

/** Days with classes up to today, oldest first. */
async function openDays(org: Id, count: number, from: string) {
  const closed = await closedDays(org, from, DAY);
  const days: string[] = [];
  for (let day = DAY; day >= from && days.length < count; day = addDays(day, -1)) if (!closed.has(day)) days.unshift(day);
  return days;
}

async function nextOpenDays(org: Id, count: number) {
  const closed = await closedDays(org, addDays(DAY, 1), addDays(DAY, 40));
  const days: string[] = [];
  for (let day = addDays(DAY, 1); days.length < count && day <= addDays(DAY, 40); day = addDays(day, 1)) if (!closed.has(day)) days.push(day);
  return days;
}

/** Fixed dates that would close today are left out, so the demo always has a working day to show. */
const notToday = <T extends { kind: string; from: string; to: string }>(events: T[]) => events.filter((e) => e.kind !== "holiday" || e.from > DAY || e.to < DAY);

// ── People ──────────────────────────────────────────────────

interface Pupil {
  _id: Id;
  name: string;
  surname: string;
  gender: "female" | "male";
  section: number;
  roll: number;
  ability: number;
  guardians: Id[];
}

/** A class list in name order, half girls and half boys. */
function classList(section: number, size: number, random: Random): Pupil[] {
  const girls = random.shuffle(GIRLS).slice(0, size / 2).map((name) => ({ name, gender: "female" as const }));
  const boys = random.shuffle(BOYS).slice(0, size / 2).map((name) => ({ name, gender: "male" as const }));
  return [...girls, ...boys]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p, i) => {
      const surname = random.pick(SURNAMES);
      return { _id: id(), name: `${p.name} ${surname}`, surname, gender: p.gender, section, roll: i + 1, ability: 0.48 + random.next() * 0.46, guardians: [] };
    });
}

function parentsOf(org: Id, pupil: Pupil, random: Random) {
  const rows = [random.pick(MOTHERS), random.pick(FATHERS)].map((name, i) => ({ _id: id(), org, name: `${name} ${pupil.surname}`, phone: phone(), occupation: random.pick(i ? ["Shopkeeper", "Accountant", "Farmer", "Engineer", "Driver"] : ["Homemaker", "Nurse", "Tailor", "Teacher", "Bank officer"]) }));
  pupil.guardians = rows.map((r) => r._id);
  return rows;
}

function studentRecord(org: Id, p: Pupil, i: number, born: number, admittedOn: string, random: Random) {
  const missing = random.next() < 0.18;
  return {
    _id: p._id,
    org,
    admissionNo: `ADM-${pad(i + 1, 5)}`,
    name: p.name,
    dob: `${born}-${pad(random.int(1, 12))}-${pad(random.int(1, 28))}`,
    gender: p.gender,
    bloodGroup: random.next() < 0.08 ? "" : random.pick(BLOOD_GROUPS),
    address: `${random.int(1, 180)}, ${random.pick(["Shastri Nagar", "Ram Nagar", "Station Road", "Lake View Colony", "Gandhi Chowk", "Old City"])}, Aravali Nagar`,
    medicalNote: i % 41 === 7 ? "Asthma. Keeps an inhaler in the bag." : i % 53 === 11 ? "Peanut allergy." : "",
    admittedOn,
    socialCategory: random.pick(["general", "general", "obc", "obc", "sc", "st", "not_stated"] as const),
    dataConsent: random.next() < 0.9 ? ("given" as const) : ("not_asked" as const),
    guardians: p.guardians.map((guardian, g) => ({ guardian, relation: g ? ("father" as const) : ("mother" as const), isPrimary: g === 0 })),
    documents: DEFAULT_DOCUMENTS.map((name, d) => ({ name, received: !(missing && d === 1 + (i % 3)), receivedOn: missing && d === 1 + (i % 3) ? null : admittedOn })),
  };
}

// ── Fees ────────────────────────────────────────────────────

interface Payment {
  student: Id;
  invoice: LeanInvoice;
  /** Whole amount due when null. */
  part: number | null;
  paidOn: string;
}

/** Posts payments in date order straight to the database, by the same allocation rules as the counter. No messages go out. */
async function postPayments(org: Id, payments: Payment[], rule: LateFeeRule, collectedBy: Id, random: Random) {
  const byStudent = new Map<string, LeanInvoice[]>();
  for (const { student, invoice } of payments) {
    const list = byStudent.get(String(student)) ?? [];
    if (!list.includes(invoice)) list.push(invoice);
    byStudent.set(String(student), list);
  }
  const receipts = payments
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn))
    .flatMap(({ student, invoice, part, paidOn }, i) => {
      const { duePaise } = allocate([invoice], 0, rule, paidOn);
      const amountPaise = part === null ? duePaise : Math.min(duePaise, Math.round((duePaise * part) / (100 * RUPEE)) * 100 * RUPEE);
      if (amountPaise <= 0) return [];
      const { allocations } = allocate([invoice], amountPaise, rule, paidOn);
      const _id = id();
      for (const a of allocations) {
        invoice.paidPaise += a.principalPaise;
        invoice.lateFeePaidPaise += a.lateFeePaise;
        invoice.receiptIds.push(_id);
      }
      const mode: PaymentMode = random.pick(["upi", "upi", "upi", "cash", "cash", "bank_transfer", "cheque", "card"] as const);
      const reference = mode === "cash" ? "" : mode === "cheque" ? `CHQ ${random.int(100000, 999999)}` : utr();
      const created = at(paidOn, `${pad(9 + (i % 6))}:${pad((i * 7) % 60)}`);
      const balanceAfterPaise = byStudent
        .get(String(student))!
        .filter((inv) => inv === invoice || inv.dueDate <= addDays(paidOn, 15))
        .reduce((sum, inv) => sum + balanceOf(inv, rule, paidOn), 0);
      return [{ _id, org, idempotencyKey: `demo-${_id}`, student, amountPaise, mode, reference, paidOn, allocations, status: "posted" as const, balanceAfterPaise, collectedBy, createdAt: created > new Date() ? new Date() : created }];
    });
  const numbers = await documentNumbers(org, "receipt", "RCP", 5, receipts.length);
  await Receipt.insertMany(receipts.map((r, i) => ({ ...r, number: numbers[i] })));
  const touched = [...new Set(payments.map((p) => p.invoice))];
  await Invoice.bulkWrite(touched.map(({ _id, paidPaise, lateFeePaidPaise, receiptIds }) => ({ updateOne: { filter: { _id, org }, update: { $set: { paidPaise, lateFeePaidPaise, receiptIds } } } })));
}

const between = (date: string, min: string, max: string) => (date < min ? min : date > max ? max : date);

// ── School ──────────────────────────────────────────────────

const STAGES = [
  { name: "Foundational", code: "FND", classes: [1, 2] },
  { name: "Preparatory", code: "PRP", classes: [3, 4, 5] },
  { name: "Middle", code: "MID", classes: [6, 7, 8] },
  { name: "Secondary", code: "SEC", classes: [9, 10] },
];
const SECTIONS = [[1, "A"], [3, "A"], [5, "A"], [6, "A"], [7, "A"], [8, "A"], [8, "B"], [9, "A"]] as const;
const [S1A, S3A, S5A, S6A, S7A, S8A, S8B, S9A] = SECTIONS.map((_, i) => i);
/** Lessons a week, 48 in all. */
const PRIMARY = { English: 10, Hindi: 9, Mathematics: 10, "Environmental Studies": 8, "Computer Science": 3, Art: 4, "Physical Education": 4 };
const UPPER = { English: 8, Hindi: 6, Sanskrit: 4, Mathematics: 8, Science: 8, "Social Science": 7, "Computer Science": 3, Art: 2, "Physical Education": 2 };

/** [name, designation, department, class teacher of, subject and sections...] */
const TEACHERS: [string, string, number | null, [string, number[]][]][] = [
  ["Meenal Dixit", "Languages", S3A, [["English", [S1A, S3A, S5A]]]],
  ["Rohit Mathur", "Languages", S8A, [["English", [S6A, S7A, S8A]]]],
  ["Ira Nair", "Languages", S6A, [["English", [S8B, S9A]], ["Social Science", [S6A]]]],
  ["Savita Pareek", "Languages", S5A, [["Hindi", [S1A, S3A, S5A]]]],
  ["Harish Tiwari", "Languages", null, [["Hindi", [S6A, S7A, S8A, S8B, S9A]]]],
  ["Vidya Joshi", "Languages", null, [["Sanskrit", [S6A, S7A, S8A, S8B, S9A]], ["Art", [S1A, S3A, S5A]]]],
  ["Kavita Rathore", "Mathematics", S8B, [["Mathematics", [S8A, S8B, S9A]]]],
  ["Alok Jain", "Mathematics", S7A, [["Mathematics", [S5A, S6A, S7A]]]],
  ["Nisha Kumawat", "Primary", S1A, [["Mathematics", [S1A, S3A]], ["Environmental Studies", [S1A]]]],
  ["Imran Khan", "Science", null, [["Science", [S6A, S7A, S8A]]]],
  ["Pallavi Saxena", "Science", S9A, [["Science", [S8B, S9A]], ["Environmental Studies", [S3A, S5A]]]],
  ["Devendra Shekhawat", "Social Science", null, [["Social Science", [S7A, S8A, S8B, S9A]]]],
  ["Ritu Bansal", "Computers", null, [["Computer Science", [S1A, S3A, S5A, S6A, S7A, S8A, S8B, S9A]], ["Art", [S6A, S7A, S8A, S8B, S9A]]]],
  ["Balraj Meena", "Sports", null, [["Physical Education", [S1A, S3A, S5A, S6A, S7A, S8A, S8B, S9A]]]],
];
const [DEMO_TEACHER, AWAY_TEACHER] = [6, 9];

async function seedSchool() {
  const random = seededRandom(20260401);
  const org = await Org.create({ name: "Aravali Vidya School (demo)", slug: SCHOOL, phone: `+91${phone()}`, email: "office@aravalischool.example", address: "Lake Road, Aravali Nagar", city: "Udaipur", state: "Rajasthan", pincode: "313001" });
  const o = org._id;
  const roles = await ensureRoles(o);
  const lateFee: LateFeeRule = { kind: "per_day", amountPaise: 20 * RUPEE, graceDays: 5, capPaise: 500 * RUPEE };
  await Institution.create({
    org: o, type: "school", name: org.name, board: "CBSE pattern (demo)", address: "Lake Road, Aravali Nagar, Udaipur 313001", phone: org.phone, email: org.email, principalName: "Sunanda Vyas",
    lateFee, upiId: "aravali-school@example", upiPayeeName: "Aravali Vidya School", libraryFinePerDayPaise: 2 * RUPEE, enquirySlug: SCHOOL, enquiryOpen: true, receiptFooter: "This is a computer-made receipt. Demo data only.",
  });
  const year = await AcademicYear.create({ org: o, ...yearDates(START), status: "active" });
  const event = (title: string, kind: string, from: string, details = "", to = from) => ({ org: o, title, kind, from, to, details });
  await CalendarEvent.insertMany(
    notToday([
      event("Independence Day", "holiday", `${START}-08-15`),
      event("Gandhi Jayanti", "holiday", `${START}-10-02`),
      event("Christmas Day", "holiday", `${START}-12-25`),
      event("Republic Day", "holiday", `${START + 1}-01-26`),
      event("Science exhibition", "event", addDays(DAY, -12), "Models by Classes 6 to 9 in the main hall."),
      event("Half-yearly examination", "exam", addDays(DAY, -4), "See the date sheet for each class.", addDays(DAY, 7)),
      event("Parent-teacher meeting", "ptm", addDays(DAY, 9), "9:00 to 12:00 in the class rooms."),
      event("Annual sports day", "event", addDays(DAY, 16), "Families are welcome from 10:00."),
    ]),
  );

  // Classes and subjects
  const classNames = STAGES.flatMap((s) => s.classes);
  const programmes = await Programme.insertMany(STAGES.map((s, i) => ({ org: o, name: s.name, code: s.code, order: i + 1 })));
  const levels = await Level.insertMany(
    STAGES.flatMap((s, i) =>
      s.classes.map((c) => ({ org: o, programme: programmes[i]._id, name: `Class ${c}`, order: c, assessment: c <= 2 ? ("descriptors" as const) : ("marks" as const), isFinal: c === 10, repeatAllowed: c >= 9 || c === 5 || c === 8 })),
    ),
  );
  const levelOf = (c: number) => levels[classNames.indexOf(c)]._id;
  const subjects = await Subject.insertMany(
    classNames.flatMap((c) =>
      Object.keys(c <= 5 ? PRIMARY : UPPER).map((name, i) => ({ org: o, level: levelOf(c), name, code: `${name.slice(0, 3).toUpperCase()}${c}`, kind: name === "Art" || name === "Physical Education" ? ("activity" as const) : ("theory" as const), order: i + 1 })),
    ),
  );
  const subjectOf = (section: number, name: string) => subjects.find((s) => s.level.equals(levelOf(SECTIONS[section][0])) && s.name === name)!;

  // Staff
  const teacherIds = TEACHERS.map(() => id());
  const office = [
    ["Sunanda Vyas", "Principal", "principal"],
    ["Tarun Goyal", "Front office executive", "office"],
    ["Mamta Agrawal", "Accountant", "accounts"],
    ["Yusuf Khan", "Librarian", "librarian"],
  ].map(([name, designation, role]) => ({ _id: id(), name, designation, role }));
  await Staff.insertMany(
    [
      ...TEACHERS.map(([name, department], i) => ({ _id: teacherIds[i], name, kind: "teaching" as const, designation: `Teacher, ${department}`, department, qualification: random.pick(["M.A., B.Ed.", "M.Sc., B.Ed.", "B.A., B.Ed.", "B.Sc., B.Ed."]) })),
      ...office.map(({ _id, name, designation }) => ({ _id, name, kind: "non_teaching" as const, designation, department: "Administration", qualification: "Graduate" })),
    ].map((s, i) => ({ ...s, org: o, staffNo: `STF-${pad(i + 1, 4)}`, phone: phone(), email: `${s.name.toLowerCase().replace(" ", ".")}@aravalischool.example`, joinedOn: `${START - 1 - (i % 8)}-04-0${1 + (i % 9)}`, address: "Aravali Nagar, Udaipur" })),
  );
  const sections = await Section.insertMany(
    SECTIONS.map(([c, name], i) => {
      const teacher = TEACHERS.findIndex((t) => t[2] === i);
      return { org: o, year: year._id, level: levelOf(c), name, classTeacher: teacher < 0 ? null : teacherIds[teacher], room: `Room ${101 + i}`, capacity: 40 };
    }),
  );

  // Timetable: every section has a full week of 48 lessons
  const lessons: (Lesson & { subjectId: Id })[] = [];
  const assignments: { section: number; teacher: number; subjectId: Id }[] = [];
  TEACHERS.forEach(([, , , teaches], teacher) => {
    for (const [name, where] of teaches)
      for (const section of where) {
        const subject = subjectOf(section, name);
        assignments.push({ section, teacher, subjectId: subject._id });
        const weekly = (SECTIONS[section][0] <= 5 ? PRIMARY : UPPER) as Record<string, number>;
        for (let i = 0; i < weekly[name]; i++) lessons.push({ section, teacher, subject: subjects.indexOf(subject), subjectId: subject._id });
      }
  });
  await TeachingAssignment.insertMany(assignments.map((a) => ({ org: o, section: sections[a.section]._id, subject: a.subjectId, teacher: teacherIds[a.teacher] })));
  const slots = buildTimetable(lessons, 6, 8, random);
  const entries = lessons.map((l, i) => ({ ...l, weekday: slots[i].day, period: slots[i].period }));
  await TimetableEntry.insertMany(entries.map((e) => ({ org: o, section: sections[e.section]._id, weekday: e.weekday, period: e.period, subject: e.subjectId, teacher: teacherIds[e.teacher], room: `Room ${101 + e.section}` })));

  // Transport
  const routes = await TransportRoute.insertMany([
    { org: o, name: "Lake Road", vehicleNo: "RJ27 DEMO 01", driverName: "Bhanwar Lal", driverPhone: phone(), attendantName: "Kamla Devi", attendantPhone: phone(), capacity: 32, stops: [["Lake Gate", "07:05", "14:50", 900], ["Ram Nagar", "07:15", "14:40", 800], ["Clock Tower", "07:25", "14:30", 700], ["Gandhi Chowk", "07:35", "14:20", 600]] },
    { org: o, name: "Station Road", vehicleNo: "RJ27 DEMO 02", driverName: "Mohan Singh", driverPhone: phone(), attendantName: "Shanti Bai", attendantPhone: phone(), capacity: 28, stops: [["Railway Station", "07:00", "14:55", 1000], ["Shastri Nagar", "07:15", "14:40", 850], ["Old City Gate", "07:30", "14:25", 650]] },
  ].map((r) => ({ ...r, stops: r.stops.map(([name, pickupTime, dropTime, fee]) => ({ name: String(name), pickupTime: String(pickupTime), dropTime: String(dropTime), monthlyFeePaise: Number(fee) * RUPEE })) })));

  const stopIds = new Map(routes.map((r) => [r, r.toObject().stops.map((s) => (s as unknown as { _id: Id })._id)]));

  // Students: 8 x 24, with 16 pairs of brothers and sisters who share guardians
  const classes = SECTIONS.map((_, i) => classList(i, 24, random));
  const pupils = classes.flat();
  const siblings = new Map<Pupil, Pupil>();
  for (const [younger, older] of [[S3A, S8B], [S1A, S5A], [S6A, S9A], [S7A, S8A]])
    for (let i = 0; i < 4; i++) {
      const [a, b] = [classes[younger][i], classes[older][i]];
      a.surname = b.surname;
      a.name = `${a.name.split(" ")[0]} ${b.surname}`;
      siblings.set(a, b);
    }
  const guardians = pupils.filter((p) => !siblings.has(p)).flatMap((p) => parentsOf(o, p, random));
  for (const [a, b] of siblings) a.guardians = b.guardians;
  const learner = classes[S8B][5];
  const [childA, childB] = [classes[S8B][0], classes[S3A][0]];
  const rte = new Set([classes[S1A][10], classes[S1A][17], classes[S3A][12], classes[S5A][15], classes[S6A][9], classes[S7A][20]]);
  const riders = new Map(random.shuffle(pupils.filter((p) => p !== childA)).slice(0, 39).concat(childA).map((p, i) => [p, routes[i % 2]]));
  const recent = new Set([classes[S1A][5], classes[S3A][15], classes[S6A][18]]);
  const monthStart = `${DAY.slice(0, 7)}-01`;
  await Guardian.insertMany(guardians);
  await Student.insertMany(
    pupils.map((p, i) => {
      const klass = SECTIONS[p.section][0];
      const route = riders.get(p);
      const record = studentRecord(o, p, i, START - klass - 5, recent.has(p) ? between(addDays(DAY, -6 - (i % 3)), monthStart, DAY) : `${START - (i % Math.min(klass, 5))}-04-0${1 + (i % 9)}`, random);
      const consent = random.next();
      const apaarConsent = consent < 0.7 ? ("given" as const) : consent < 0.8 ? ("refused" as const) : ("not_asked" as const);
      const main = guardians.find((g) => g._id.equals(p.guardians[0]))!;
      return {
        ...record,
        apaarConsent,
        apaarId: apaarConsent === "given" ? `DEMO${pad(i + 1, 8)}` : "",
        penNumber: random.next() < 0.85 ? `PEN${pad(i + 1, 8)}` : "",
        feeCategory: rte.has(p) ? ("rte" as const) : ("regular" as const),
        dataConsentBy: record.dataConsent === "given" ? main.name : "",
        dataConsentAt: record.dataConsent === "given" ? at(record.admittedOn) : null,
        transport: route ? { route: route._id, stop: stopIds.get(route)![i % route.stops.length] } : null,
      };
    }),
  );
  await Enrolment.insertMany(pupils.map((p) => ({ org: o, student: p._id, year: year._id, section: sections[p.section]._id, rollNo: p.roll, from: year.startDate })));
  await Promise.all([setCounter(o, "admission", pupils.length), setCounter(o, "staff", TEACHERS.length + office.length)]);

  // Logins
  const admin = await addLogin(org, roles, "admin", "Raghav Kothari", "admin@aravalischool.example", null, "Administrator");
  const desk: Record<string, Id> = {};
  for (const s of office) {
    desk[s.role] = await addLogin(org, roles, s.role, s.name, `${s.role}@aravalischool.example`, s._id, s.designation);
    await Staff.updateOne({ _id: s._id }, { user: desk[s.role] });
  }
  const teacherUser = await addLogin(org, roles, "teacher", TEACHERS[DEMO_TEACHER][0], "teacher@aravalischool.example", teacherIds[DEMO_TEACHER], "Class teacher, 8 B");
  const studentUser = await addLogin(org, roles, "student", learner.name, "student@aravalischool.example", learner._id);
  const parent = guardians.find((g) => g._id.equals(childA.guardians[0]))!;
  const parentUser = await addLogin(org, roles, "parent", parent.name, "parent@aravalischool.example", parent._id);
  await Promise.all([
    Staff.updateOne({ _id: teacherIds[DEMO_TEACHER] }, { user: teacherUser }),
    Student.updateOne({ _id: learner._id }, { user: studentUser }),
    Guardian.updateOne({ _id: parent._id }, { user: parentUser, email: "parent@aravalischool.example" }),
  ]);

  // Attendance: the last 30 working days. Today is still open for 8 B and two more sections.
  const days = await openDays(o, 30, year.startDate);
  const isOpen = days.at(-1) === DAY;
  const short = new Set([classes[S8B][14], classes[S9A][3], classes[S6A][21], classes[S5A][8]].map((p) => String(p._id)));
  const takers = new Map(sections.map((s, i) => [i, s]));
  const sheets = days.flatMap((date, d) =>
    [...takers].flatMap(([i, section]) => {
      if (date === DAY && [S8B, S7A, S3A].includes(i)) return [];
      const marks = markDay(classes[i].map((p) => p._id), d, short, random);
      return [{ org: o, section: section._id, date, period: 0, marks, version: 1, clientKey: `demo-${i}-${date}`, takenBy: i === S8B ? teacherUser : desk.office, takenAt: at(date, "08:10"), alerted: marks.filter((m) => m.status === "absent").map((m) => m.student) }];
    }),
  );
  await AttendanceSession.insertMany(sheets.map((s) => ({ ...s, takenAt: s.takenAt > new Date() ? new Date() : s.takenAt })));

  const lastSheet = await AttendanceSession.findOne({ org: o, section: sections[S8B]._id }).sort({ date: -1 });
  if (lastSheet) {
    const wrong = lastSheet.marks.find((m) => String(m.student) === String(classes[S8B][9]._id))!;
    wrong.status = "absent";
    if (!lastSheet.alerted.some((s) => s.equals(wrong.student))) lastSheet.alerted.push(wrong.student);
    await lastSheet.save();
    await AttendanceCorrection.create({ org: o, session: lastSheet._id, student: wrong.student, date: lastSheet.date, period: 0, from: "absent", to: "late", reason: "Reached at 8:25, after the register was saved.", requestedBy: teacherUser });
  }

  // Staff register, leave and today's cover
  const staffIds = [...teacherIds, ...office.map((s) => s._id)];
  await StaffAttendance.insertMany(
    days.filter((d) => d !== DAY).slice(-10).map((date) => ({
      org: o,
      date,
      version: 1,
      rows: staffIds.map((staff) => {
        const r = random.next();
        const status = r < 0.03 ? ("absent" as const) : r < 0.06 ? ("half_day" as const) : ("present" as const);
        return { staff, status, inTime: status === "absent" ? "" : `07:${pad(random.int(35, 58))}`, note: "" };
      }),
    })),
  );
  await Leave.insertMany([
    { org: o, kind: "staff", staff: teacherIds[AWAY_TEACHER], type: "sick", from: DAY, to: DAY, days: 1, reason: "Fever, advised rest.", status: "approved", requestedBy: desk.office, decidedBy: desk.principal },
    { org: o, kind: "staff", staff: teacherIds[3], type: "casual", from: addDays(DAY, 5), to: addDays(DAY, 6), days: 2, reason: "Family function in Jodhpur.", requestedBy: desk.office },
    { org: o, kind: "student", student: childA._id, from: addDays(DAY, 2), to: addDays(DAY, 3), days: 2, reason: "Going out of town for a wedding.", requestedBy: parentUser },
    { org: o, kind: "student", student: classes[S8B][11]._id, from: addDays(DAY, 1), to: addDays(DAY, 1), days: 1, reason: "Dental appointment.", requestedBy: desk.office },
  ]);
  if (isOpen) {
    const weekday = schoolWeekday(DAY);
    const todays = entries.filter((e) => e.weekday === weekday);
    const free = (teacher: number, period: number) => teacher !== AWAY_TEACHER && !todays.some((e) => e.teacher === teacher && e.period === period);
    const open = todays.filter((e) => e.teacher === AWAY_TEACHER).sort((a, b) => a.period - b.period);
    // The demo teacher takes the cover when one falls in a free period of hers.
    const lesson = open.find((e) => free(DEMO_TEACHER, e.period)) ?? open[0];
    if (lesson) {
      const substitute = free(DEMO_TEACHER, lesson.period) ? DEMO_TEACHER : TEACHERS.findIndex((_, t) => free(t, lesson.period));
      if (substitute >= 0) await Substitution.create({ org: o, date: DAY, section: sections[lesson.section]._id, period: lesson.period, subject: lesson.subjectId, absentTeacher: teacherIds[AWAY_TEACHER], substitute: teacherIds[substitute] });
    }
  }

  // Exams
  const scale = await GradingScale.create({
    org: o, name: "Nine-point scale", passPercent: 33, isDefault: true,
    bands: ([["A1", 91, 10, "Outstanding"], ["A2", 81, 9, "Excellent"], ["B1", 71, 8, "Very good"], ["B2", 61, 7, "Good"], ["C1", 51, 6, "Fair"], ["C2", 41, 5, "Average"], ["D", 33, 4, "Pass"], ["E", 0, 0, "Needs improvement"]] as const).map(([grade, minPercent, point, label]) => ({ grade, minPercent, point, label })),
  });
  const firstDays = days.length > 9 ? days.slice(2, 9) : [DAY];
  const periodic = await Exam.create({ org: o, year: year._id, name: "Periodic Test 1", kind: "periodic", startDate: firstDays[0], endDate: firstDays.at(-1), status: "marks_open", sections: sections.slice(1).map((s) => s._id), scale: scale._id });
  await addPapers(o, periodic, 40, 0);
  const ahead = [...days.filter((d) => d !== DAY).slice(-3), ...(await nextOpenDays(o, 5))];
  const halfYearly = await Exam.create({
    org: o, year: year._id, name: "Half-yearly Examination", kind: "half_yearly", startDate: ahead[0], endDate: ahead.at(-1), status: "marks_open", sections: sections.map((s) => s._id), scale: scale._id,
    components: [{ exam: periodic._id, weight: 20 }], ownWeight: 80,
  });
  await addPapers(o, halfYearly, 80, 20);

  const paperOrder = ["Mathematics", "English", "Hindi", "Science", "Environmental Studies", "Social Science", "Sanskrit", "Computer Science"];
  const nameOf = new Map(subjects.map((s) => [String(s._id), s.name]));
  const indexOfSection = new Map(sections.map((s, i) => [String(s._id), i]));
  const marks: { org: Id; paper: Id; student: Id; state: "scored" | "absent"; theory: number | null; internal: number | null; enteredBy: Id }[] = [];
  for (const exam of [periodic, halfYearly]) {
    const papers = await ExamPaper.find({ org: o, exam: exam._id });
    for (const paper of papers) {
      const section = indexOfSection.get(String(paper.section))!;
      const name = nameOf.get(String(paper.subject))!;
      const position = paperOrder.filter((n) => papers.some((p) => p.section.equals(paper.section) && nameOf.get(String(p.subject)) === n)).indexOf(name);
      const first = exam === periodic;
      paper.set({ date: (first ? firstDays : ahead)[position] ?? null, startTime: "09:00", endTime: first ? "10:00" : "12:00", room: `Room ${101 + section}` });
      const half = !first && name === "Mathematics" && section === S8B;
      const done = first || half || (!first && position === 0 && section !== S9A) || (!first && position === 1 && section % 2 === 0 && section !== S8B);
      if (done)
        for (const pupil of half ? classes[section].slice(0, 12) : classes[section]) {
          const absent = random.next() < 0.02;
          marks.push({ org: o, paper: paper._id, student: pupil._id, state: absent ? "absent" : "scored", theory: absent ? null : scoreFor(paper.maxTheory, pupil.ability, random), internal: absent || !paper.maxInternal ? null : scoreFor(paper.maxInternal, pupil.ability + 0.08, random), enteredBy: section === S8B ? teacherUser : admin });
        }
      if (done && !half) paper.status = "submitted";
      await paper.save();
    }
  }
  await Mark.insertMany(marks);
  const REMARKS = ["Steady work. Keep revising a little every day.", "Participates well in class.", "Good effort. Needs more practice in written work.", "A careful and curious learner."];
  const skills = (["Communication", "Teamwork", "Creativity", "Self-discipline"] as const).map((name) => ({ name, level: "progressing" as const }));
  await ReportCard.insertMany(classes[S8B].map((p, i) => ({ org: o, exam: periodic._id, student: p._id, section: sections[S8B]._id, remark: REMARKS[i % REMARKS.length], skills: skills.map((s, j) => ({ ...s, level: random.pick(["progressing", "proficient", j ? "beginner" : "proficient"] as const) })) })));
  await publish(o, periodic.toObject() as LeanExam, at(between(addDays(periodic.endDate, 5), periodic.endDate, DAY), "16:00"));

  // Fees
  const [tuition, annual, examFee] = await FeeHead.insertMany([
    { org: o, name: "Tuition fee", rteExempt: true },
    { org: o, name: "Annual charges" },
    { org: o, name: "Examination fee" },
  ]);
  const DUE = [`${START}-04-10`, `${START}-07-10`, `${START}-10-10`, `${START + 1}-01-10`];
  const structures = await FeeStructure.insertMany(
    ([["Classes 1 to 5", 1, 5, 7500, 3000, 500], ["Classes 6 to 10", 6, 10, 9500, 3500, 700]] as const).map(([name, from, to, fee, yearly, exam]) => ({
      org: o,
      year: year._id,
      name,
      levels: classNames.filter((c) => c >= from && c <= to).map(levelOf),
      installments: DUE.map((dueDate, q) => ({
        name: `Quarter ${q + 1}`,
        dueDate,
        transportMonths: 3,
        lines: [{ head: tuition._id, amountPaise: fee * RUPEE }, ...(q === 0 ? [{ head: annual._id, amountPaise: yearly * RUPEE }] : []), ...(q % 2 ? [{ head: examFee._id, amountPaise: exam * RUPEE }] : [])],
      })),
      billed: true,
    })),
  );
  await Concession.insertMany([
    ...[...siblings.keys()].slice(0, 6).map((p) => ({ org: o, student: p._id, year: year._id, head: tuition._id, kind: "percent" as const, percent: 10, reason: "Brother or sister in the school", createdBy: desk.accounts })),
    { org: o, student: classes[S9A][7]._id, year: year._id, head: null, kind: "amount" as const, amountPaise: 2000 * RUPEE, reason: "Merit award", createdBy: desk.accounts },
  ]);
  for (let q = 0; q < 3; q++) for (const s of structures) await billInstallment(o, s.toObject(), s.toObject().installments[q]);
  const invoices = await Invoice.find({ org: o }).sort({ dueDate: 1, _id: 1 }).lean<LeanInvoice[]>();
  const invoicesOf = new Map<string, LeanInvoice[]>();
  for (const invoice of invoices) invoicesOf.set(String(invoice.student), [...(invoicesOf.get(String(invoice.student)) ?? []), invoice]);
  const payments: Payment[] = [];
  const claimed = new Map<Pupil, LeanInvoice>();
  pupils.forEach((p, i) => {
    invoicesOf.get(String(p._id))?.forEach((invoice, q) => {
      const usual = between(addDays(invoice.dueDate, random.int(-6, 5)), year.startDate, DAY);
      const late = between(addDays(DAY, -random.int(0, 13)), year.startDate, DAY);
      const last = q === 2;
      const group = i % 20;
      if (last && (p === childA || p === learner)) claimed.set(p, invoice);
      if (last && p === childB) return;
      // Of every 20 families: 11 on time, 3 late but cleared, 3 part paid, 3 unpaid.
      if (last && (group >= 17 || p === learner)) return;
      if (last && (group >= 14 || p === childA)) payments.push({ student: p._id, invoice, part: 0.5, paidOn: usual });
      else if (last && group >= 11) payments.push({ student: p._id, invoice, part: null, paidOn: late });
      else if (q === 1 && group === 19) payments.push({ student: p._id, invoice, part: 0.6, paidOn: usual });
      else payments.push({ student: p._id, invoice, part: null, paidOn: usual });
    });
  });
  await postPayments(o, payments, lateFee, desk.accounts, random);
  await PaymentClaim.insertMany(
    [...claimed].map(([p, invoice], i) => ({ org: o, student: p._id, amountPaise: balanceOf(invoice, lateFee, addDays(DAY, -1)), utr: utr(), paidOn: addDays(DAY, -1), submittedBy: p === childA ? parentUser : studentUser, createdAt: at(addDays(DAY, -1), `${18 + i}:20`) })),
  );

  // Enquiries
  const stages: [IEnquiry["stage"], number | null][] = [["new", 0], ["new", 0], ["new", 1], ["contacted", 0], ["contacted", 2], ["contacted", 4], ["visit", 0], ["visit", 3], ["applied", 2], ["applied", 5], ["offered", 1], ["enrolled", null], ["lost", null], ["lost", null]];
  const joined = classes[S6A][18];
  const enquiryRows = stages.map(([stage, followUp], i) => {
    const surname = random.pick(SURNAMES);
    const lost = stage === "lost";
    const child = stage === "enrolled" ? joined : null;
    const created = at(addDays(DAY, -2 - i * 3), "11:15");
    return {
      _id: id(), org: o, number: `ENQ-${pad(i + 1, 5)}`, studentName: child?.name ?? `${random.pick(i % 2 ? GIRLS : BOYS)} ${surname}`, guardianName: `${random.pick(FATHERS)} ${child?.surname ?? surname}`, phone: phone(),
      level: levelOf(child ? 6 : random.pick([1, 3, 6, 9])), source: (["walk_in", "website", "phone", "referral", "event"] as const)[i % 5], stage, followUpOn: followUp === null ? null : addDays(DAY, followUp), assignedTo: desk.office,
      lostReason: lost ? (i % 2 ? "Chose a school closer to home" : "Fees above budget") : "", createdAt: created,
      notes: stage === "new" ? [] : [{ _id: id(), text: random.pick(["Asked about the bus route and timings.", "Wants to see the classrooms before deciding.", "Asked for the fee details, shared on call."]), by: "Tarun Goyal", at: addDays(DAY, -1) < DAY ? at(addDays(DAY, -1), "12:00") : created }],
    };
  });
  await Enquiry.insertMany(enquiryRows);
  await Promise.all([setCounter(o, "enquiry", enquiryRows.length), Student.updateOne({ _id: joined._id }, { enquiry: enquiryRows.find((e) => e.stage === "enrolled")!._id })]);

  // Notices
  const notices = await Notice.insertMany(
    ([
      ["Half-yearly date sheet", "The half-yearly date sheet is now in the app. Students should reach their seats by 8:50.", "everyone", [], false, true, 3, desk.principal],
      ["Parent-teacher meeting", `Please meet the class teacher on ${addDays(DAY, 9).split("-").reverse().join("/")} between 9:00 and 12:00. Confirm that you have read this.`, "families", [], true, false, 2, desk.principal],
      ["Marks entry", "Please finish entering half-yearly marks within three days of each paper.", "staff", [], true, false, 2, desk.principal],
      ["Bring geometry boxes", "Class 8 B will need a geometry box for the next two weeks of Mathematics.", "sections", [sections[S8B]._id], false, false, 1, teacherUser],
      ["Winter uniform", "Students may wear the winter uniform until the end of February.", "families", [], false, false, 9, desk.office],
      ["Science exhibition", "Thank you to everyone who came to the exhibition. Photos are on the notice board.", "everyone", [], false, false, 11, desk.office],
    ] as const).map(([title, body, audience, where, needsAck, pinned, ago, createdBy], i) => ({ org: o, title, body, audience, sections: [...where], needsAck, pinned, createdBy, clientKey: `demo-notice-${i}`, createdAt: at(addDays(DAY, -ago), "15:00") })),
  );
  await NoticeRead.insertMany([
    { org: o, notice: notices[0]._id, user: teacherUser, readAt: at(addDays(DAY, -2)) },
    { org: o, notice: notices[0]._id, user: parentUser, readAt: at(addDays(DAY, -2)) },
    { org: o, notice: notices[2]._id, user: teacherUser, readAt: at(addDays(DAY, -1)), acknowledgedAt: at(addDays(DAY, -1)) },
    { org: o, notice: notices[4]._id, user: parentUser, readAt: at(addDays(DAY, -8)) },
  ]);

  // Homework
  const upcomingDay = (await nextOpenDays(o, 3))[1] ?? addDays(DAY, 2);
  const tasks: [number, string, string, string, string, string][] = [
    [S8B, "Mathematics", "Exercise on linear equations", "Questions 1 to 10. Show every step.", addDays(DAY, -2), DAY],
    [S8B, "Mathematics", "Graph paper practice", "Plot the five lines from today's lesson.", DAY, upcomingDay],
    [S8A, "Mathematics", "Exercise on linear equations", "Questions 1 to 10. Show every step.", addDays(DAY, -3), addDays(DAY, -1)],
    [S9A, "Mathematics", "Triangles: proofs", "Write the proofs of theorems 1 and 2.", addDays(DAY, -1), addDays(DAY, 1)],
    [S8B, "Science", "Diagram of a cell", "Draw and label a plant cell.", addDays(DAY, -1), upcomingDay],
    [S8B, "English", "Letter writing", "A letter to the editor on keeping the lake clean.", addDays(DAY, -4), addDays(DAY, -1)],
    [S3A, "English", "Read the story aloud", "Read the story of the crow and the pitcher to someone at home.", DAY, upcomingDay],
    [S3A, "Environmental Studies", "Leaves around us", "Collect three different leaves and name them.", addDays(DAY, -2), addDays(DAY, 1)],
    [S7A, "Social Science", "Map work", "Mark the main rivers on an outline map.", addDays(DAY, -3), addDays(DAY, 1)],
    [S6A, "Science", "Food groups chart", "Make a chart of what you ate in one day.", addDays(DAY, -5), addDays(DAY, -2)],
  ];
  const homework = await Homework.insertMany(
    tasks.map(([section, name, title, details, assignedOn, dueOn], i) => {
      const subject = subjectOf(section, name);
      const teacher = assignments.find((a) => a.section === section && a.subjectId.equals(subject._id))!.teacher;
      return { org: o, section: sections[section]._id, subject: subject._id, teacher: teacherIds[teacher], title, details, assignedOn, dueOn, clientKey: `demo-homework-${i}:${sections[section]._id}` };
    }),
  );
  await HomeworkStatus.insertMany(
    homework.flatMap((h, i) => {
      if (h.assignedOn === DAY) return [];
      const past = h.dueOn < DAY;
      return classes[tasks[i][0]].flatMap((p) => {
        const r = random.next();
        if (r < 0.25) return [];
        const status = past && i !== 2 ? (r < 0.35 ? ("incomplete" as const) : ("checked" as const)) : ("done" as const);
        return [{ org: o, homework: h._id, student: p._id, status, remark: status === "incomplete" ? "Please finish and show again." : "" }];
      });
    }),
  );

  // Library: 12 books out, 3 of them late
  const books = BOOKS.map(([title, author, category], i) => ({ _id: id(), org: o, title, author, category, isbn: "", shelf: `${"ABCDE"[i % 5]}${1 + (i % 6)}`, copies: 1 + (i % 4), available: 1 + (i % 4), active: true }));
  const borrowers = [childA, childB, learner, ...random.shuffle(pupils.filter((p) => ![childA, childB, learner].includes(p))).slice(0, 7)];
  const issues = books.slice(6, 18).map((book, i) => {
    book.available -= 1;
    const dueOn = i < 3 ? addDays(DAY, -2 - i * 3) : i === 3 ? DAY : addDays(DAY, i);
    const teacher = i >= borrowers.length ? teacherIds[i - borrowers.length + DEMO_TEACHER] : null;
    const student = teacher ? null : borrowers[(i + 1) % borrowers.length]._id;
    return { org: o, book: book._id, borrowerKind: teacher ? ("staff" as const) : ("student" as const), student, staff: teacher, borrowerId: (teacher ?? student)!, issuedOn: addDays(dueOn, -14), dueOn };
  });
  await Book.insertMany(books);
  await BookIssue.insertMany(issues);

  // Certificates
  const kinds: [CertificateKind, Pupil, string][] = [["bonafide", classes[S9A][4], "Bank account"], ["bonafide", classes[S7A][13], "Scholarship form"], ["character", classes[S9A][16], "Sports trials"]];
  for (const [i, [kind, p, purpose]] of kinds.entries()) {
    const [number] = await documentNumbers(o, `cert-${kind}`, kind === "bonafide" ? "BON" : "CHR", 4);
    const student = (await Student.findById(p._id).lean())!;
    await Certificate.create({
      org: o, number, kind, student: p._id, issuedOn: addDays(DAY, -4 - i * 5), purpose, issuedBy: desk.office,
      snapshot: { studentName: p.name, guardianName: guardians.find((g) => g._id.equals(p.guardians[0]))!.name, dob: student.dob, admissionNo: student.admissionNo, sectionLabel: `Class ${SECTIONS[p.section].join(" ")}`, yearName: year.name, admittedOn: student.admittedOn, leftOn: null, conduct: "Good", reasonForLeaving: "" },
    });
  }
}

/** Builds the cards and publishes, dated in the past. Families are not told. */
async function publish(org: Id, exam: LeanExam, publishedAt: Date) {
  await buildReportCards(org, exam);
  await ReportCard.updateMany({ org, exam: exam._id }, { publishedAt });
  await Exam.updateOne({ _id: exam._id }, { status: "published", publishedAt });
}

// ── College ─────────────────────────────────────────────────

type Course = [name: string, teacher: number, elective?: true];
const COURSES: { code: string; name: string; department: string; first: Course[]; third: Course[] }[] = [
  {
    code: "BCom", name: "Bachelor of Commerce", department: "Commerce",
    first: [["Financial Accounting", 0], ["Business Law", 1], ["Business Organisation", 2], ["Business Mathematics", 3], ["Communicative English", 4]],
    third: [["Corporate Accounting", 0], ["Cost Accounting", 0], ["Income Tax", 1], ["Business Statistics", 3], ["E-Commerce", 2, true], ["Principles of Marketing", 2, true]],
  },
  {
    code: "BCA", name: "Bachelor of Computer Applications", department: "Computer Applications",
    first: [["Programming in C", 5], ["Digital Logic", 6], ["Discrete Mathematics", 3], ["Computer Fundamentals", 6], ["Communicative English", 4]],
    third: [["Data Structures", 5], ["Object Oriented Programming", 5], ["Database Systems", 6], ["Operating Systems", 6], ["Web Design", 5, true], ["Numerical Methods", 3, true]],
  },
];
const LECTURERS = [["Sudha Mehta", "Commerce"], ["Arvind Purohit", "Commerce"], ["Tanuja Soni", "Commerce"], ["Mahesh Yadav", "Mathematics"], ["Farida Khan", "English"], ["Nitin Gehlot", "Computer Applications"], ["Swati Chauhan", "Computer Applications"]];
const DEMO_LECTURER = 5;

async function seedCollege() {
  const random = seededRandom(20260715);
  const org = await Org.create({ name: "Aravali Degree College (demo)", slug: COLLEGE, phone: `+91${phone()}`, email: "office@aravalicollege.example", address: "College Road, Aravali Nagar", city: "Udaipur", state: "Rajasthan", pincode: "313001" });
  const o = org._id;
  const roles = await ensureRoles(o);
  const lateFee: LateFeeRule = { kind: "flat", amountPaise: 250 * RUPEE, graceDays: 7, capPaise: 0 };
  await Institution.create({
    org: o, type: "college", attendanceMode: "period", name: org.name, board: "Affiliated university (demo)", address: "College Road, Aravali Nagar, Udaipur 313001", phone: org.phone, email: org.email, principalName: "Sudha Mehta",
    lateFee, upiId: "aravali-college@example", upiPayeeName: "Aravali Degree College", libraryFinePerDayPaise: 5 * RUPEE, enquirySlug: COLLEGE, enquiryOpen: true, receiptFooter: "This is a computer-made receipt. Demo data only.",
  });
  const [last, year] = await AcademicYear.insertMany([{ org: o, ...yearDates(START - 1), status: "closed" }, { org: o, ...yearDates(START), status: "active" }]);
  await CalendarEvent.insertMany(notToday([
    { org: o, title: "Christmas Day", kind: "holiday", from: `${START}-12-25`, to: `${START}-12-25` },
    { org: o, title: "Republic Day", kind: "holiday", from: `${START + 1}-01-26`, to: `${START + 1}-01-26` },
    { org: o, title: "Career guidance talk", kind: "event", from: addDays(DAY, 6), to: addDays(DAY, 6), details: "Seminar hall, 11:00." },
  ]));

  const programmes = await Programme.insertMany(COURSES.map((c, i) => ({ org: o, name: c.name, code: c.code, department: c.department, order: i + 1 })));
  const levels = await Level.insertMany(programmes.flatMap((p) => Array.from({ length: 6 }, (_, i) => ({ org: o, programme: p._id, name: `Semester ${i + 1}`, order: i + 1, isFinal: i === 5 }))));
  const semester = (course: number, n: number) => levels[course * 6 + n - 1]._id;
  const subjects = await Subject.insertMany(
    COURSES.flatMap((c, i) =>
      ([[1, c.first], [3, c.third]] as const).flatMap(([n, list]) => list.map(([name, , elective], j) => ({ org: o, level: semester(i, n), name, code: `${c.code.toUpperCase()}${n}0${j + 1}`, kind: "theory" as const, elective: Boolean(elective), credits: 4, order: j + 1 }))),
    ),
  );
  const teacherIds = LECTURERS.map(() => id());
  await Staff.insertMany(
    [...LECTURERS.map(([name, department], i) => ({ _id: teacherIds[i], name, department, kind: "teaching" as const, designation: "Assistant Professor", qualification: "Postgraduate, NET" })), { _id: id(), name: "Govind Saini", department: "Administration", kind: "non_teaching" as const, designation: "Office superintendent", qualification: "Graduate" }].map((s, i) => ({
      ...s, org: o, staffNo: `STF-${pad(i + 1, 4)}`, phone: phone(), email: `${s.name.toLowerCase().replace(" ", ".")}@aravalicollege.example`, joinedOn: `${START - 2 - (i % 5)}-07-01`,
    })),
  );

  // Four running sections, and last year's Semester 1 that today's Semester 3 students came from
  const running = COURSES.flatMap((c, course) => [{ course, n: 1, list: c.first }, { course, n: 3, list: c.third }]);
  const coordinators = [1, 0, 6, DEMO_LECTURER];
  const sections = await Section.insertMany(running.map((r, i) => ({ org: o, year: year._id, level: semester(r.course, r.n), name: "A", classTeacher: teacherIds[coordinators[i]], room: `Hall ${i + 1}`, capacity: 60 })));
  const oldSections = await Section.insertMany(COURSES.map((_, i) => ({ org: o, year: last._id, level: semester(i, 1), name: "A", classTeacher: teacherIds[i ? 6 : 1], room: `Hall ${i + 5}`, capacity: 60, status: "closed" })));
  const subjectOf = (course: number, n: number, name: string) => subjects.find((s) => s.level.equals(semester(course, n)) && s.name === name)!;

  const lessons: (Lesson & { subjectId: Id })[] = running.flatMap((r, section) =>
    r.list.flatMap(([name, teacher, elective]) => {
      const subject = subjectOf(r.course, r.n, name);
      return Array.from({ length: elective ? 4 : 5 }, () => ({ section, teacher, subject: subjects.indexOf(subject), subjectId: subject._id }));
    }),
  );
  await TeachingAssignment.insertMany([
    ...running.flatMap((r, section) => r.list.map(([name, teacher]) => ({ org: o, section: sections[section]._id, subject: subjectOf(r.course, r.n, name)._id, teacher: teacherIds[teacher] }))),
    ...COURSES.flatMap((c, i) => c.first.map(([name, teacher]) => ({ org: o, section: oldSections[i]._id, subject: subjectOf(i, 1, name)._id, teacher: teacherIds[teacher] }))),
  ]);
  const slots = buildTimetable(lessons, 6, 5, random);
  const entries = lessons.map((l, i) => ({ ...l, weekday: slots[i].day, period: slots[i].period }));
  await TimetableEntry.insertMany(entries.map((e) => ({ org: o, section: sections[e.section]._id, weekday: e.weekday, period: e.period, subject: e.subjectId, teacher: teacherIds[e.teacher], room: `Hall ${e.section + 1}` })));

  // Students
  const classes = running.map((_, i) => classList(i, 20, random));
  const pupils = classes.flat();
  const guardians = pupils.flatMap((p) => parentsOf(o, p, random));
  await Guardian.insertMany(guardians);
  await Student.insertMany(pupils.map((p, i) => ({ ...studentRecord(o, p, i, START - (running[p.section].n === 1 ? 18 : 19), `${START - (running[p.section].n === 1 ? 0 : 1)}-07-0${1 + (i % 9)}`, random), dataConsentBy: p.name })));
  const electivesOf = (p: Pupil) => {
    const pair = running[p.section].list.filter((c) => c[2]);
    return pair.length ? [subjectOf(running[p.section].course, 3, pair[p.roll % 2][0])._id] : [];
  };
  await Enrolment.insertMany(
    pupils.flatMap((p) => {
      const { course, n } = running[p.section];
      const now = { org: o, student: p._id, year: year._id, section: sections[p.section]._id, rollNo: p.roll, electives: electivesOf(p), from: `${START}-07-01`, status: "active" as const, to: null as string | null, next: null as object | null };
      if (n === 1) return [now];
      return [{ ...now, year: last._id, section: oldSections[course]._id, electives: [], from: `${START - 1}-07-01`, to: `${START}-06-30`, status: "promoted" as const, next: { action: "promote", year: year._id, section: sections[p.section]._id } }, now];
    }),
  );
  await Promise.all([setCounter(o, "admission", pupils.length), setCounter(o, "staff", LECTURERS.length + 1)]);

  const admin = await addLogin(org, roles, "admin", "Leela Bhatt", "admin@aravalicollege.example", null, "Administrator");
  const teacherUser = await addLogin(org, roles, "teacher", LECTURERS[DEMO_LECTURER][0], "teacher@aravalicollege.example", teacherIds[DEMO_LECTURER], "Assistant Professor");
  const learner = classes[3][4];
  const studentUser = await addLogin(org, roles, "student", learner.name, "student@aravalicollege.example", learner._id);
  await Promise.all([Staff.updateOne({ _id: teacherIds[DEMO_LECTURER] }, { user: teacherUser }), Student.updateOne({ _id: learner._id }, { user: studentUser })]);

  // Attendance for every lesson of the 15 working days before today
  const days = (await openDays(o, 16, year.startDate)).filter((d) => d !== DAY).slice(-15);
  const short = new Set([classes[1][6], classes[3][11]].map((p) => String(p._id)));
  const elective = new Set(subjects.filter((s) => s.elective).map((s) => String(s._id)));
  await AttendanceSession.insertMany(
    days.flatMap((date, d) =>
      entries
        .filter((e) => e.weekday === schoolWeekday(date))
        .map((e) => {
          const students = classes[e.section].filter((p) => !elective.has(String(e.subjectId)) || electivesOf(p).some((x) => x.equals(e.subjectId)));
          const marks = markDay(students.map((p) => p._id), d, short, random);
          return { org: o, section: sections[e.section]._id, date, period: e.period, subject: e.subjectId, marks, version: 1, clientKey: `demo-${e.section}-${date}-${e.period}`, takenBy: e.teacher === DEMO_LECTURER ? teacherUser : admin, takenAt: at(date, `${pad(8 + e.period)}:05`), alerted: marks.filter((m) => m.status === "absent").map((m) => m.student) };
        }),
    ),
  );

  // Semester 1 results of last year
  const scale = await GradingScale.create({
    org: o, name: "Ten-point scale", passPercent: 40, isDefault: true,
    bands: ([["O", 90, 10, "Outstanding"], ["A+", 80, 9, "Excellent"], ["A", 70, 8, "Very good"], ["B+", 60, 7, "Good"], ["B", 50, 6, "Above average"], ["C", 45, 5, "Average"], ["P", 40, 4, "Pass"], ["F", 0, 0, "Fail"]] as const).map(([grade, minPercent, point, label]) => ({ grade, minPercent, point, label })),
  });
  const exam = await Exam.create({ org: o, year: last._id, name: "Semester 1 End Examination", kind: "semester_end", startDate: `${START - 1}-12-01`, endDate: `${START - 1}-12-15`, status: "marks_open", sections: oldSections.map((s) => s._id), scale: scale._id });
  await addPapers(o, exam, 70, 30);
  const papers = await ExamPaper.find({ org: o, exam: exam._id });
  const marks = [];
  for (const paper of papers) {
    const course = oldSections.findIndex((s) => s._id.equals(paper.section));
    const position = papers.filter((p) => p.section.equals(paper.section)).indexOf(paper);
    paper.set({ date: `${START - 1}-12-${pad(1 + position * 3)}`, startTime: "10:00", endTime: "13:00", room: `Hall ${course + 5}`, status: "submitted" });
    await paper.save();
    for (const p of classes[course * 2 + 1]) marks.push({ org: o, paper: paper._id, student: p._id, state: "scored" as const, theory: scoreFor(70, p.ability, random), internal: scoreFor(30, p.ability + 0.08, random), enteredBy: admin });
  }
  await Mark.insertMany(marks);
  await publish(o, exam.toObject() as LeanExam, at(`${START}-01-20`, "15:00"));

  // Semester fees: every second student has paid
  const [tuition, examFee] = await FeeHead.insertMany([{ org: o, name: "Semester tuition" }, { org: o, name: "University examination fee" }]);
  const structure = await FeeStructure.create({
    org: o, year: year._id, name: "Semester fees", levels: running.map((r) => semester(r.course, r.n)), billed: true,
    installments: [{ name: "Semester fee", dueDate: addDays(DAY, -40), lines: [{ head: tuition._id, amountPaise: 18000 * RUPEE }, { head: examFee._id, amountPaise: 1500 * RUPEE }] }],
  });
  await billInstallment(o, structure.toObject(), structure.toObject().installments[0]);
  const invoices = await Invoice.find({ org: o }).sort({ _id: 1 }).lean<LeanInvoice[]>();
  const paid = invoices.filter((_, i) => i % 2 === 0).map((invoice, i) => ({ student: invoice.student, invoice, part: null, paidOn: addDays(DAY, -(i % 4 ? 36 + (i % 9) : i % 13)) }));
  await postPayments(o, paid, lateFee, admin, random);

  await Notice.create({ org: o, title: "Internal marks", body: "Internal marks for this semester will be entered before the end of the month.", audience: "everyone", createdBy: admin, clientKey: "demo-notice-0", createdAt: at(addDays(DAY, -2), "14:00") });
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Demo data does not run in production");
  password = process.env.DEMO_PASSWORD ?? "";
  if (password.length < 8) throw new Error("Set DEMO_PASSWORD (8 or more characters) in server/.env");
  await mongoose.connect(assertLocalDatabase(process.env.MONGODB_URI));
  // Unique indexes must exist before the data does.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await removeOldDemo();
  await seedSchool();
  await seedCollege();
  console.log("Demo data is ready. Sign in with the password from DEMO_PASSWORD:");
  for (const login of logins) console.log(`  ${login.org}  ${login.role.padEnd(14)} ${login.email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
