import { ACTIONS, BASE_RESOURCES, OWNER_KEY, type Action, type DefaultRole, type Permissions, type Resource } from "./actions";

export const RESOURCES: Resource[] = [
  { key: "enquiries", label: "Enquiries", group: "People" },
  { key: "students", label: "Students", group: "People" },
  { key: "certificates", label: "Certificates", group: "People" },
  { key: "staff", label: "Staff records", group: "People" },
  { key: "staff_attendance", label: "Staff attendance and approvals", group: "People" },
  { key: "leaves", label: "Leave", group: "People" },
  { key: "academics", label: "Classes and subjects", group: "Learning" },
  { key: "timetable", label: "Timetable and covers", group: "Learning" },
  { key: "attendance", label: "Student attendance", group: "Learning" },
  { key: "homework", label: "Homework", group: "Learning" },
  { key: "exams", label: "Exams and results", group: "Learning" },
  { key: "marks", label: "Marks entry", group: "Learning" },
  { key: "library", label: "Library", group: "Learning" },
  { key: "fees", label: "Fees and invoices", group: "Fees" },
  { key: "payments", label: "Payments and receipts", group: "Fees" },
  { key: "claims", label: "UPI claims", group: "Fees" },
  { key: "notices", label: "Notices and calendar", group: "School" },
  { key: "transport", label: "Transport", group: "School" },
  { key: "reports", label: "Reports", group: "School" },
  ...BASE_RESOURCES,
];

export const ALL_PERMISSIONS: Permissions = Object.fromEntries(RESOURCES.map((r) => [r.key, [...ACTIONS]]));

const LETTERS: Record<string, Action> = { R: "read", C: "create", U: "update", D: "delete" };
/** "RCU" becomes read, create, update. */
const grant = (rows: Record<string, string>): Permissions => Object.fromEntries(Object.entries(rows).map(([key, letters]) => [key, [...letters].map((l) => LETTERS[l])]));

/** The first role is the owner: it always holds every permission and cannot be edited. */
export const DEFAULT_ROLES: DefaultRole[] = [
  { key: OWNER_KEY, name: "Administrator", description: "Full access to everything", permissions: ALL_PERMISSIONS },
  {
    key: "principal",
    name: "Principal",
    description: "Sees the whole institution, approves leave and runs exams",
    permissions: grant({
      enquiries: "RU", students: "RU", certificates: "RC", staff: "RCU", academics: "RCU", timetable: "RCUD", attendance: "RCU", staff_attendance: "RCU",
      leaves: "RCU", homework: "R", exams: "RCUD", marks: "RU", fees: "R", payments: "R", claims: "R", notices: "RCUD", transport: "R", library: "R", reports: "R",
      users: "R", roles: "R", settings: "R", activity: "R",
    }),
  },
  {
    key: "office",
    name: "Front office",
    description: "Enquiries, admissions, records, covers and certificates",
    permissions: grant({
      enquiries: "RCUD", students: "RCU", certificates: "RC", staff: "R", academics: "R", timetable: "RCUD", attendance: "R", staff_attendance: "RCU",
      leaves: "RC", exams: "R", notices: "RCU", transport: "RCUD", library: "R", reports: "R",
    }),
  },
  {
    key: "accounts",
    name: "Accounts",
    description: "Fee structures, invoices, receipts and claims",
    permissions: grant({
      students: "R", certificates: "R", staff: "R", academics: "R", leaves: "RC", fees: "RCUD", payments: "RCUD", claims: "RU", notices: "R", transport: "R", reports: "R",
    }),
  },
  {
    key: "librarian",
    name: "Librarian",
    description: "Books, issues and returns",
    permissions: grant({ students: "R", staff: "R", academics: "R", leaves: "RC", notices: "R", library: "RCUD" }),
  },
  {
    key: "teacher",
    name: "Teacher",
    description: "Attendance, homework and marks for their own classes",
    permissions: grant({
      students: "R", academics: "R", timetable: "R", attendance: "RCU", leaves: "RCU", homework: "RCUD", exams: "R", marks: "RCU", notices: "RC", library: "R",
    }),
  },
  {
    key: "student",
    name: "Student",
    description: "Their own timetable, homework, attendance and results",
    permissions: grant({
      students: "R", timetable: "R", attendance: "R", leaves: "R", homework: "R", exams: "R", fees: "R", payments: "R", claims: "RC", notices: "R", library: "R",
    }),
  },
  {
    key: "parent",
    name: "Parent",
    description: "Their own children's records, leave and fees",
    permissions: grant({
      students: "R", timetable: "R", attendance: "R", leaves: "RC", homework: "R", exams: "R", fees: "R", payments: "R", claims: "RC", notices: "R", library: "R",
    }),
  },
];
