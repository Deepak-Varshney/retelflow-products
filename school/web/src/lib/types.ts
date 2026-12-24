// Response types for docs/CONTRACT.md. Me, Org, Role and User live in base-types.ts.
// Day fields are "YYYY-MM-DD" in IST. "HH:mm" is IST clock time. *At fields are ISO moments. *Paise fields are integer paise.
// Paged endpoints return { items, total, page, limit } of the named row type.

// ---------------------------------------------------------------- enum lists

export const INSTITUTION_TYPES = ["school", "college"] as const;
export type InstitutionType = (typeof INSTITUTION_TYPES)[number];

export const TERMS: Record<
  InstitutionType,
  {
    programme: string;
    programmes: string;
    level: string;
    levels: string;
    section: string;
    sections: string;
    classTeacher: string;
    rollNo: string;
    reportCard: string;
  }
> = {
  school: {
    programme: "Stage",
    programmes: "Stages",
    level: "Class",
    levels: "Classes",
    section: "Section",
    sections: "Sections",
    classTeacher: "Class teacher",
    rollNo: "Roll no.",
    reportCard: "Report card",
  },
  college: {
    programme: "Programme",
    programmes: "Programmes",
    level: "Semester",
    levels: "Semesters",
    section: "Section",
    sections: "Sections",
    classTeacher: "Class coordinator",
    rollNo: "Roll no.",
    reportCard: "Grade sheet",
  },
};

export const ATTENDANCE_MODES = ["daily", "period"] as const;
export type AttendanceMode = (typeof ATTENDANCE_MODES)[number];

export const YEAR_STATUSES = ["planned", "active", "closed"] as const;
export type YearStatus = (typeof YEAR_STATUSES)[number];

export const LEVEL_ASSESSMENTS = ["marks", "descriptors"] as const;
export type LevelAssessment = (typeof LEVEL_ASSESSMENTS)[number];

export const SUBJECT_KINDS = ["theory", "practical", "activity"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

export const SECTION_STATUSES = ["active", "closed"] as const;
export type SectionStatus = (typeof SECTION_STATUSES)[number];

export const GENDERS = ["female", "male", "other"] as const;
export type Gender = (typeof GENDERS)[number];

export const STUDENT_STATUSES = ["active", "left", "alumni"] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const SOCIAL_CATEGORIES = ["general", "obc", "sc", "st", "not_stated"] as const;
export type SocialCategory = (typeof SOCIAL_CATEGORIES)[number];

export const FEE_CATEGORIES = ["regular", "rte", "staff_ward"] as const;
export type FeeCategory = (typeof FEE_CATEGORIES)[number];

export const CONSENT_STATES = ["not_asked", "given", "refused"] as const;
export type ConsentState = (typeof CONSENT_STATES)[number];

export const GUARDIAN_RELATIONS = ["mother", "father", "guardian"] as const;
export type GuardianRelation = (typeof GUARDIAN_RELATIONS)[number];

export const ENROLMENT_STATUSES = ["active", "promoted", "repeated", "completed", "left"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const ENQUIRY_STAGES = ["new", "contacted", "visit", "applied", "offered", "enrolled", "lost"] as const;
export type EnquiryStage = (typeof ENQUIRY_STAGES)[number];

export const ENQUIRY_SOURCES = ["walk_in", "phone", "website", "referral", "event", "other"] as const;
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];

export const STAFF_KINDS = ["teaching", "non_teaching"] as const;
export type StaffKind = (typeof STAFF_KINDS)[number];

export const STAFF_STATUSES = ["active", "left"] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const ATTENDANCE_STATUSES = ["present", "absent", "late", "leave"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const STAFF_DAY_STATUSES = ["present", "absent", "half_day", "leave"] as const;
export type StaffDayStatus = (typeof STAFF_DAY_STATUSES)[number];

export const REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const LEAVE_TYPES = ["casual", "sick", "earned", "unpaid"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const HOMEWORK_STATUSES = ["pending", "done", "checked", "incomplete"] as const;
export type HomeworkState = (typeof HOMEWORK_STATUSES)[number];

export const EXAM_KINDS = ["unit_test", "periodic", "half_yearly", "annual", "internal", "semester_end"] as const;
export type ExamKind = (typeof EXAM_KINDS)[number];

export const EXAM_STATUSES = ["draft", "marks_open", "published"] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];

export const PAPER_STATUSES = ["open", "submitted"] as const;
export type PaperStatus = (typeof PAPER_STATUSES)[number];

export const MARK_STATES = ["scored", "absent", "exempt"] as const;
export type MarkState = (typeof MARK_STATES)[number];

export const SKILL_LEVELS = ["beginner", "progressing", "proficient"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const RESULTS = ["pass", "needs_improvement", "not_applicable"] as const;
export type Result = (typeof RESULTS)[number];

export const LATE_FEE_KINDS = ["none", "flat", "per_day"] as const;
export type LateFeeKind = (typeof LATE_FEE_KINDS)[number];

export const CONCESSION_KINDS = ["percent", "amount"] as const;
export type ConcessionKind = (typeof CONCESSION_KINDS)[number];

export const INVOICE_STATUSES = ["due", "partial", "paid", "overdue", "cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_MODES = ["cash", "upi", "card", "cheque", "bank_transfer"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const RECEIPT_STATUSES = ["processing", "posted", "cancelled", "failed"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const CLAIM_STATUSES = ["submitted", "confirming", "confirmed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const NOTICE_AUDIENCES = ["everyone", "staff", "families", "sections"] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

export const EVENT_KINDS = ["holiday", "event", "ptm", "exam"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const ISSUE_STATUSES = ["issued", "returned", "lost"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const CERTIFICATE_KINDS = ["bonafide", "character", "transfer"] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

export const PROMOTION_ACTIONS = ["promote", "repeat", "complete"] as const;
export type PromotionAction = (typeof PROMOTION_ACTIONS)[number];

export const WEEKDAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
  { value: 7, label: "Sunday", short: "Sun" },
] as const;

/** Labels whose text is not just the capitalised key. Fall back to the key with underscores replaced by spaces. */
export const LABELS: Record<string, string> = {
  rte: "RTE",
  obc: "OBC",
  sc: "SC",
  st: "ST",
  upi: "UPI",
  ptm: "Parent-teacher meeting",
  staff_ward: "Staff ward",
  not_stated: "Not stated",
  not_asked: "Not asked yet",
  walk_in: "Walk-in",
  visit: "Campus visit",
  half_yearly: "Half-yearly",
  semester_end: "Semester end",
  per_day: "Per day",
  needs_improvement: "Needs improvement",
  marks_open: "Marks entry open",
  transfer: "Transfer certificate",
  bonafide: "Bonafide certificate",
  character: "Character certificate",
};

// ---------------------------------------------------------------- shared

export interface Ref {
  _id: string;
  name: string;
}

export interface SectionRef {
  _id: string;
  /** Ready to show, e.g. "Class 8 B" or "BCom Semester 3 A". */
  label: string;
}

export interface StudentRef {
  _id: string;
  name: string;
  admissionNo: string;
  rollNo: number | null;
  section: SectionRef | null;
}

export interface StaffRef {
  _id: string;
  name: string;
  staffNo: string;
}

// ---------------------------------------------------------------- institution and academics

export interface Period {
  no: number;
  name: string;
  start: string;
  end: string;
  isBreak: boolean;
}

export interface LateFeeRule {
  kind: LateFeeKind;
  amountPaise: number;
  graceDays: number;
  /** 0 means no cap. */
  capPaise: number;
}

export interface Institution {
  _id: string;
  type: InstitutionType;
  name: string;
  board: string;
  affiliationNo: string;
  udiseCode: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  attendanceMode: AttendanceMode;
  /** Teachers may save or change a sheet until this time on the same day. */
  attendanceLockTime: string;
  minAttendancePercent: number;
  workingDays: number[];
  periods: Period[];
  lateFee: LateFeeRule;
  /** Empty hides the UPI option for families. */
  upiId: string;
  upiPayeeName: string;
  libraryLoanDays: number;
  libraryFinePerDayPaise: number;
  enquirySlug: string;
  enquiryOpen: boolean;
  receiptFooter: string;
  /** Skill names rated by the class teacher on report cards. */
  skills: string[];
}

export interface AcademicYear {
  _id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: YearStatus;
}

export interface Programme {
  _id: string;
  name: string;
  code: string;
  /** Used by colleges, empty for schools. */
  department: string;
  order: number;
  active: boolean;
}

export interface Level {
  _id: string;
  name: string;
  programme: Ref;
  order: number;
  assessment: LevelAssessment;
  isFinal: boolean;
  repeatAllowed: boolean;
}

export interface Section {
  _id: string;
  name: string;
  label: string;
  year: Ref;
  level: Ref;
  programme: Ref;
  classTeacher: StaffRef | null;
  room: string;
  capacity: number;
  strength: number;
  status: SectionStatus;
}

export interface Subject {
  _id: string;
  name: string;
  code: string;
  level: Ref;
  kind: SubjectKind;
  elective: boolean;
  /** 0 for schools. */
  credits: number;
  order: number;
  active: boolean;
}

export interface TeachingAssignment {
  _id: string;
  section: SectionRef;
  subject: Ref;
  teacher: StaffRef;
}

export interface GradeBand {
  grade: string;
  minPercent: number;
  point: number;
  label: string;
}

export interface GradingScale {
  _id: string;
  name: string;
  passPercent: number;
  bands: GradeBand[];
  isDefault: boolean;
}

/** GET /academics/setup: everything the filters and forms need in one call. */
export interface AcademicSetup {
  years: AcademicYear[];
  activeYear: AcademicYear | null;
  programmes: Programme[];
  levels: Level[];
  sections: Section[];
  subjects: Subject[];
  scales: GradingScale[];
}

// ---------------------------------------------------------------- people

export interface Guardian {
  _id: string;
  name: string;
  phone: string;
  email: string;
  occupation: string;
  hasLogin: boolean;
}

export interface StudentGuardian extends Guardian {
  relation: GuardianRelation;
  isPrimary: boolean;
}

export interface StudentRow extends StudentRef {
  gender: Gender;
  status: StudentStatus;
  primaryGuardian: { name: string; phone: string } | null;
  /** null when the reader has no "fees" read permission. */
  duePaise: number | null;
}

export interface EnrolmentItem {
  _id: string;
  year: Ref;
  section: SectionRef;
  rollNo: number | null;
  status: EnrolmentStatus;
  electives: Ref[];
  from: string;
  to: string | null;
}

export interface DocumentCheck {
  name: string;
  received: boolean;
  receivedOn: string | null;
}

export interface StudentDetail extends StudentRef {
  dob: string;
  gender: Gender;
  bloodGroup: string;
  address: string;
  /** Allergies or conditions staff should know. */
  medicalNote: string;
  status: StudentStatus;
  admittedOn: string;
  leftOn: string | null;
  previousSchool: string;
  /** The next three are omitted for teacher, parent and student readers. */
  socialCategory?: SocialCategory;
  feeCategory?: FeeCategory;
  penNumber?: string;
  apaarId: string;
  apaarConsent: ConsentState;
  dataConsent: ConsentState;
  dataConsentBy: string;
  dataConsentAt: string | null;
  guardians: StudentGuardian[];
  enrolments: EnrolmentItem[];
  documents: DocumentCheck[];
  transport: { route: Ref; stop: { _id: string; name: string; pickupTime: string; dropTime: string } } | null;
  siblings: StudentRef[];
  hasLogin: boolean;
  attendancePercent: number | null;
}

export interface LoginCreated {
  login: string;
  /** Returned once, only when a new login is made or the password is reset. */
  temporaryPassword: string;
}

export interface StaffRow extends StaffRef {
  kind: StaffKind;
  designation: string;
  department: string;
  phone: string;
  email: string;
  status: StaffStatus;
  hasLogin: boolean;
  today: StaffDayStatus | null;
}

export interface LeaveBalance {
  type: LeaveType;
  allowed: number;
  used: number;
}

export interface StaffDetail extends StaffRow {
  joinedOn: string;
  leftOn: string | null;
  address: string;
  qualification: string;
  balances: LeaveBalance[];
  classTeacherOf: SectionRef[];
  assignments: TeachingAssignment[];
}

export interface EnquiryNote {
  _id: string;
  text: string;
  by: string;
  at: string;
}

export interface EnquiryRow {
  _id: string;
  number: string;
  studentName: string;
  guardianName: string;
  phone: string;
  level: Ref | null;
  source: EnquirySource;
  stage: EnquiryStage;
  followUpOn: string | null;
  assignedTo: Ref | null;
  createdAt: string;
}

export interface EnquiryDetail extends EnquiryRow {
  dob: string | null;
  gender: Gender | null;
  email: string;
  address: string;
  previousSchool: string;
  lostReason: string;
  notes: EnquiryNote[];
  student: StudentRef | null;
}

/** GET /public/enquiry/:slug */
export interface PublicEnquiryForm {
  institution: { name: string; type: InstitutionType; address: string; phone: string };
  levels: Ref[];
}

// ---------------------------------------------------------------- timetable

export interface TimetableEntry {
  _id: string;
  section: SectionRef;
  weekday: number;
  period: number;
  subject: Ref;
  teacher: StaffRef;
  room: string;
}

export interface Timetable {
  periods: Period[];
  workingDays: number[];
  entries: TimetableEntry[];
}

/** One lesson on a real date, after substitutions. */
export interface DayLesson {
  period: number;
  start: string;
  end: string;
  section: SectionRef;
  subject: Ref;
  /** Who takes it today. */
  teacher: StaffRef;
  room: string;
  /** Set when the regular teacher is away and this lesson is covered. */
  coveringFor: StaffRef | null;
  attendanceTaken: boolean;
}

export interface CoverNeed {
  date: string;
  period: number;
  start: string;
  end: string;
  section: SectionRef;
  subject: Ref;
  absentTeacher: StaffRef;
  substitution: { _id: string; substitute: StaffRef } | null;
  /** Free that period, same subject first, then fewest lessons that day. */
  suggestions: (StaffRef & { lessonsToday: number; sameSubject: boolean })[];
}

// ---------------------------------------------------------------- attendance and leave

export interface SheetStudent {
  _id: string;
  name: string;
  rollNo: number | null;
  gender: Gender;
  /** Saved status, or "leave" when an approved leave covers the day, else "present". */
  status: AttendanceStatus;
  note: string;
  /** Absent on the previous marked day. */
  wasAbsent: boolean;
}

export interface AttendanceSheet {
  section: SectionRef;
  date: string;
  /** 0 in daily mode. */
  period: number;
  subject: Ref | null;
  saved: boolean;
  /** null until first saved. Send it back on save. */
  version: number | null;
  takenBy: string | null;
  takenAt: string | null;
  locked: boolean;
  canEdit: boolean;
  /** Set when the day is a holiday or weekly off. */
  closedReason: string | null;
  students: SheetStudent[];
}

export interface AttendanceCounts {
  present: number;
  absent: number;
  late: number;
  leave: number;
  total: number;
}

export interface AttendanceSaved {
  version: number;
  counts: AttendanceCounts;
  /** Families told about an absence by this save. */
  alerted: number;
}

export interface SectionDayAttendance {
  section: SectionRef;
  classTeacher: StaffRef | null;
  expected: number;
  taken: number;
  counts: AttendanceCounts;
}

export interface StudentAttendance {
  student: StudentRef;
  from: string;
  to: string;
  counts: AttendanceCounts;
  percent: number | null;
  minPercent: number;
  days: { date: string; period: number; subject: Ref | null; status: AttendanceStatus; note: string }[];
  /** Period mode only, else empty. */
  bySubject: { subject: Ref; attended: number; total: number; percent: number }[];
}

export interface AttendanceCorrection {
  _id: string;
  student: StudentRef;
  date: string;
  period: number;
  from: AttendanceStatus;
  to: AttendanceStatus;
  reason: string;
  status: RequestStatus;
  requestedBy: string;
  decidedBy: string | null;
  createdAt: string;
}

export interface StaffDay {
  date: string;
  version: number | null;
  rows: { staff: StaffRef; designation: string; status: StaffDayStatus | null; inTime: string; note: string; onLeave: boolean }[];
}

export interface StudentLeave {
  _id: string;
  student: StudentRef;
  from: string;
  to: string;
  reason: string;
  status: RequestStatus;
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string;
  createdAt: string;
}

export interface StaffLeave {
  _id: string;
  staff: StaffRef;
  type: LeaveType;
  from: string;
  to: string;
  days: number;
  reason: string;
  status: RequestStatus;
  lessonsToCover: number;
  decidedBy: string | null;
  decisionNote: string;
  createdAt: string;
}

// ---------------------------------------------------------------- homework

export interface HomeworkItem {
  _id: string;
  section: SectionRef;
  subject: Ref;
  teacher: StaffRef;
  title: string;
  details: string;
  link: string;
  assignedOn: string;
  dueOn: string;
  counts: { done: number; checked: number; incomplete: number; total: number };
  /** Present only when the call carries ?student=. */
  mine?: { status: HomeworkState; remark: string };
}

export interface HomeworkDetail extends HomeworkItem {
  students: { _id: string; name: string; rollNo: number | null; status: HomeworkState; remark: string }[];
}

// ---------------------------------------------------------------- exams

export interface ExamRow {
  _id: string;
  name: string;
  kind: ExamKind;
  year: Ref;
  startDate: string;
  endDate: string;
  status: ExamStatus;
  sections: SectionRef[];
  papers: number;
  papersSubmitted: number;
  publishedAt: string | null;
}

export interface ExamPaper {
  _id: string;
  exam: Ref;
  section: SectionRef;
  subject: Ref;
  date: string | null;
  startTime: string;
  endTime: string;
  room: string;
  maxTheory: number;
  /** 0 when there is no internal part. */
  maxInternal: number;
  status: PaperStatus;
  teacher: StaffRef | null;
  entered: number;
  total: number;
  examStatus: ExamStatus;
}

export interface ExamDetail extends ExamRow {
  scale: GradingScale;
  passSeparately: boolean;
  /** Weights of earlier exams folded into this result. ownWeight plus these is 100. */
  components: { exam: Ref; weight: number }[];
  ownWeight: number;
  items: ExamPaper[];
}

export interface MarkRow {
  student: { _id: string; name: string; rollNo: number | null };
  /** null until entered. */
  state: MarkState | null;
  theory: number | null;
  internal: number | null;
}

export interface MarkSheet {
  paper: ExamPaper;
  canEdit: boolean;
  rows: MarkRow[];
}

export interface RemarkRow {
  student: { _id: string; name: string; rollNo: number | null };
  remark: string;
  skills: { name: string; level: SkillLevel | null }[];
}

export interface RemarkSheet {
  exam: Ref;
  section: SectionRef;
  canEdit: boolean;
  rows: RemarkRow[];
}

export interface ReportLine {
  subject: string;
  kind: SubjectKind;
  credits: number;
  state: MarkState;
  theory: number | null;
  internal: number | null;
  maxTheory: number;
  maxInternal: number;
  /** One per component exam, in exam.components order. Empty when there are none. */
  components: { exam: string; percent: number | null; weight: number }[];
  percent: number | null;
  grade: string;
  point: number;
  passed: boolean;
}

export interface ReportCard {
  _id: string;
  exam: Ref;
  year: string;
  student: StudentRef;
  guardianName: string;
  dob: string;
  assessment: LevelAssessment;
  lines: ReportLine[];
  obtained: number;
  max: number;
  percent: number | null;
  grade: string;
  /** Colleges only. */
  sgpa: number | null;
  cgpa: number | null;
  result: Result;
  attendancePercent: number | null;
  skills: { name: string; level: SkillLevel | null }[];
  remark: string;
  classTeacher: string;
  publishedAt: string;
}

export interface ReportCardRow {
  _id: string;
  exam: Ref;
  student: StudentRef;
  percent: number | null;
  grade: string;
  sgpa: number | null;
  result: Result;
  publishedAt: string;
}

// ---------------------------------------------------------------- fees

export interface FeeHead {
  _id: string;
  name: string;
  /** Students in the RTE fee category are not billed for this head. */
  rteExempt: boolean;
  active: boolean;
}

export interface FeeInstallment {
  _id: string;
  name: string;
  dueDate: string;
  /** Months of transport fee added for students who use a route. */
  transportMonths: number;
  lines: { head: Ref; amountPaise: number }[];
  totalPaise: number;
}

export interface FeeStructure {
  _id: string;
  name: string;
  year: Ref;
  levels: Ref[];
  installments: FeeInstallment[];
  totalPaise: number;
  /** Once true, amounts and dates cannot be edited. */
  billed: boolean;
}

export interface Concession {
  _id: string;
  student: StudentRef;
  year: Ref;
  /** null applies to every head except transport. */
  head: Ref | null;
  kind: ConcessionKind;
  percent: number;
  amountPaise: number;
  reason: string;
  active: boolean;
  createdBy: string;
}

export interface InvoiceLine {
  name: string;
  amountPaise: number;
  concessionPaise: number;
}

export interface Invoice {
  _id: string;
  number: string;
  student: StudentRef;
  title: string;
  dueDate: string;
  lines: InvoiceLine[];
  grossPaise: number;
  concessionPaise: number;
  /** grossPaise - concessionPaise */
  netPaise: number;
  /** Paid against netPaise. */
  paidPaise: number;
  lateFeePaidPaise: number;
  /** Late fee still owed as of today. */
  lateFeeDuePaise: number;
  lateFeeWaivedPaise: number;
  /** netPaise - paidPaise + lateFeeDuePaise. 0 when cancelled. */
  balancePaise: number;
  status: InvoiceStatus;
}

export interface GenerateResult {
  created: number;
  alreadyBilled: number;
  /** Students whose invoice would be zero. */
  skipped: number;
}

export interface FeeAccount {
  student: StudentRef;
  guardian: { name: string; phone: string } | null;
  invoices: Invoice[];
  receipts: ReceiptRow[];
  balancePaise: number;
  overduePaise: number;
  /** For families: null when the institution has no UPI ID. */
  upi: { id: string; payeeName: string } | null;
  pendingClaims: PaymentClaim[];
}

export interface ReceiptRow {
  _id: string;
  number: string;
  student: StudentRef;
  amountPaise: number;
  mode: PaymentMode;
  reference: string;
  paidOn: string;
  status: ReceiptStatus;
  collectedBy: string;
  createdAt: string;
}

export interface Receipt extends ReceiptRow {
  guardianName: string;
  allocations: { invoice: string; invoiceNumber: string; title: string; principalPaise: number; lateFeePaise: number }[];
  /** Student balance after this receipt was posted. */
  balanceAfterPaise: number;
  cancelReason: string;
  footer: string;
}

export interface PaymentClaim {
  _id: string;
  student: StudentRef;
  amountPaise: number;
  utr: string;
  paidOn: string;
  status: ClaimStatus;
  submittedBy: string;
  rejectReason: string;
  receipt: string | null;
  createdAt: string;
}

export interface DueRow {
  student: StudentRef;
  guardian: { name: string; phone: string } | null;
  balancePaise: number;
  overduePaise: number;
  oldestDueDate: string;
  daysOverdue: number;
  lastReminderOn: string | null;
}

export interface ReminderResult {
  sent: number;
  alreadyToday: number;
  noContact: number;
}

// ---------------------------------------------------------------- notices and calendar

export interface Notice {
  _id: string;
  title: string;
  body: string;
  audience: NoticeAudience;
  sections: SectionRef[];
  needsAck: boolean;
  pinned: boolean;
  createdBy: string;
  createdAt: string;
  read: boolean;
  acknowledged: boolean;
  /** Only for the author and readers with notices:update. */
  reach?: { recipients: number; read: number; acknowledged: number };
}

export interface CalendarEvent {
  _id: string;
  title: string;
  kind: EventKind;
  from: string;
  to: string;
  details: string;
}

// ---------------------------------------------------------------- transport, library, certificates

export interface TransportStop {
  _id: string;
  name: string;
  pickupTime: string;
  dropTime: string;
  monthlyFeePaise: number;
  riders: number;
}

export interface TransportRoute {
  _id: string;
  name: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  attendantName: string;
  attendantPhone: string;
  capacity: number;
  riders: number;
  stops: TransportStop[];
  active: boolean;
}

export interface TransportRouteDetail extends TransportRoute {
  students: (StudentRef & { stop: string; stopName: string; guardianPhone: string })[];
}

export interface Book {
  _id: string;
  title: string;
  author: string;
  isbn: string;
  category: string;
  shelf: string;
  copies: number;
  available: number;
  active: boolean;
}

export interface BookIssue {
  _id: string;
  book: { _id: string; title: string; author: string };
  borrower: { kind: "student" | "staff"; _id: string; name: string; detail: string };
  issuedOn: string;
  dueOn: string;
  returnedOn: string | null;
  status: IssueStatus;
  daysLate: number;
  finePaise: number;
  finePaid: boolean;
}

export interface Certificate {
  _id: string;
  number: string;
  kind: CertificateKind;
  student: StudentRef;
  issuedOn: string;
  purpose: string;
  issuedBy: string;
  /** Values frozen on the day of issue. */
  snapshot: {
    studentName: string;
    guardianName: string;
    dob: string;
    admissionNo: string;
    sectionLabel: string;
    yearName: string;
    admittedOn: string;
    leftOn: string | null;
    conduct: string;
    reasonForLeaving: string;
  };
}

// ---------------------------------------------------------------- promotion

export interface PromotionPreview {
  from: SectionRef;
  nextLevel: Ref | null;
  isFinal: boolean;
  repeatAllowed: boolean;
  targets: { year: Ref; sections: SectionRef[]; repeatSections: SectionRef[] }[];
  rows: { student: StudentRef; lastResult: Result | null; percent: number | null; attendancePercent: number | null; duePaise: number }[];
}

export interface PromotionResult {
  moved: number;
  alreadyMoved: number;
  failed: { student: string; name: string; message: string }[];
}

// ---------------------------------------------------------------- role homes

export interface TeacherHome {
  staff: StaffRef;
  date: string;
  closedReason: string | null;
  lessons: DayLesson[];
  /** Daily mode: class teacher sections. Period mode: today's lessons. */
  attendanceTasks: { section: SectionRef; period: number; subject: Ref | null; saved: boolean; locked: boolean; counts: AttendanceCounts | null }[];
  homeworkToCheck: { _id: string; title: string; section: SectionRef; dueOn: string; done: number; total: number }[];
  marksDue: ExamPaper[];
  studentLeaves: StudentLeave[];
  classTeacherOf: SectionRef[];
  teaches: { section: SectionRef; subject: Ref }[];
  notices: Notice[];
}

export interface LearnerHome {
  student: StudentRef;
  date: string;
  closedReason: string | null;
  todayStatus: AttendanceStatus | null;
  attendancePercent: number | null;
  minPercent: number;
  lessons: DayLesson[];
  homework: HomeworkItem[];
  upcomingPapers: ExamPaper[];
  latestResult: ReportCardRow | null;
  /** null when the reader may not see fees. */
  fees: { balancePaise: number; overduePaise: number; nextDueDate: string | null } | null;
  notices: Notice[];
  events: CalendarEvent[];
}

export interface ParentHome {
  children: StudentRef[];
  /** The child named by ?student=, or the first one. null when no child is linked. */
  selected: LearnerHome | null;
}

export interface PrincipalHome {
  date: string;
  closedReason: string | null;
  students: AttendanceCounts;
  sectionsNotMarked: SectionDayAttendance[];
  staff: { present: number; absent: number; leave: number; notMarked: number; total: number };
  coverOpen: number;
  approvals: { staffLeaves: number; corrections: number };
  /** null without payments:read. */
  money: { todayPaise: number; monthPaise: number; overduePaise: number } | null;
  admissions: { open: number; followUpsToday: number; enrolledThisMonth: number };
  attendanceTrend: { date: string; percent: number }[];
  collectionTrend: { date: string; amountPaise: number }[];
  events: CalendarEvent[];
}

export interface OfficeHome {
  date: string;
  followUps: EnquiryRow[];
  funnel: { stage: EnquiryStage; count: number }[];
  sectionsNotMarked: SectionDayAttendance[];
  staffNotMarked: number;
  coverOpen: number;
  incompleteRecords: number;
  recentAdmissions: StudentRow[];
}

export interface AccountsHome {
  date: string;
  todayPaise: number;
  todayByMode: { mode: PaymentMode; amountPaise: number; count: number }[];
  monthPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  claims: PaymentClaim[];
  recentReceipts: ReceiptRow[];
  topDues: DueRow[];
  collectionTrend: { date: string; amountPaise: number }[];
}

export interface LibraryHome {
  titles: number;
  copies: number;
  issued: number;
  overdue: BookIssue[];
  dueToday: BookIssue[];
}

// ---------------------------------------------------------------- reports

export interface AttendanceReport {
  from: string;
  to: string;
  minPercent: number;
  bySection: { section: SectionRef; percent: number | null; belowMin: number; strength: number }[];
  shortage: { student: StudentRef; percent: number; attended: number; total: number }[];
}

export interface CollectionReport {
  from: string;
  to: string;
  totalPaise: number;
  principalPaise: number;
  lateFeePaise: number;
  count: number;
  byMode: { mode: PaymentMode; amountPaise: number; count: number }[];
  byDay: { date: string; amountPaise: number; count: number }[];
  receipts: ReceiptRow[];
}

export interface DuesReport {
  outstandingPaise: number;
  overduePaise: number;
  ageing: { bucket: "not_due" | "1_30" | "31_60" | "61_90" | "over_90"; amountPaise: number; students: number }[];
  bySection: { section: SectionRef; billedPaise: number; paidPaise: number; balancePaise: number }[];
}

export interface ResultsReport {
  exam: Ref;
  sections: { section: SectionRef; appeared: number; passed: number; averagePercent: number | null }[];
  subjects: { subject: string; averagePercent: number | null; highestPercent: number | null; belowPass: number }[];
  grades: { grade: string; count: number }[];
}

export interface AdmissionsReport {
  from: string;
  to: string;
  stages: { stage: EnquiryStage; count: number }[];
  sources: { source: EnquirySource; enquiries: number; enrolled: number }[];
  lostReasons: { reason: string; count: number }[];
}

export interface RecordsReport {
  total: number;
  complete: number;
  rows: { student: StudentRef; missing: string[]; apaarConsent: ConsentState; dataConsent: ConsentState }[];
}
