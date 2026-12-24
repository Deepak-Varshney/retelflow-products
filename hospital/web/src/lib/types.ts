// API shapes for the hospital product. Agreement: docs/CONTRACT.md.
// Days are "YYYY-MM-DD" (IST), clock times "HH:mm", moments ISO strings, money integer paise.
// Me, Org, Role, User and Paged live in base-types.ts.

/* ---------- Lists used by the UI ---------- */

export const ROLE_KEYS = ["owner", "admin", "doctor", "nurse", "reception", "billing", "pharmacist", "lab", "pathologist"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const SEXES = ["male", "female", "other"] as const;
export type Sex = (typeof SEXES)[number];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const ALLERGY_STATUSES = ["not_asked", "none_known", "listed"] as const;
export type AllergyStatus = (typeof ALLERGY_STATUSES)[number];

export const ALLERGY_SEVERITIES = ["mild", "moderate", "severe", "unknown"] as const;
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];

export const APPOINTMENT_STATUSES = ["booked", "waiting", "in_consult", "on_hold", "skipped", "done", "cancelled", "no_show"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_PRIORITIES = ["normal", "senior", "emergency"] as const;
export type AppointmentPriority = (typeof APPOINTMENT_PRIORITIES)[number];

export const QUEUE_MOVES = ["check_in", "call", "hold", "resume", "skip", "recall", "cancel", "no_show"] as const;
export type QueueMove = (typeof QUEUE_MOVES)[number];

export const NOTE_STATUSES = ["draft", "signed"] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const MEDICINE_FORMS = ["tablet", "capsule", "syrup", "injection", "drops", "ointment", "inhaler", "sachet", "consumable", "other"] as const;
export type MedicineForm = (typeof MEDICINE_FORMS)[number];

export const DRUG_SCHEDULES = ["none", "H", "H1", "X"] as const;
export type DrugSchedule = (typeof DRUG_SCHEDULES)[number];

export const ROUTES = ["oral", "iv", "im", "sc", "topical", "inhaled", "eye", "ear", "nasal", "rectal", "other"] as const;
export type Route = (typeof ROUTES)[number];

/** Quick-pick chips. Free text is allowed and nothing is ever preselected. */
export const FREQUENCY_CHIPS = ["1-0-0", "0-1-0", "0-0-1", "1-0-1", "1-1-1", "1-1-1-1", "Once a week", "When needed"] as const;
export const TIMING_CHIPS = ["Before food", "After food", "With food", "Empty stomach", "At bedtime"] as const;

export const WARD_TYPES = ["general", "semi_private", "private", "emergency", "icu", "ccu", "iccu", "nicu"] as const;
export type WardType = (typeof WARD_TYPES)[number];

export const BED_STATUSES = ["free", "occupied", "cleaning", "blocked"] as const;
export type BedStatus = (typeof BED_STATUSES)[number];

export const ADMISSION_STATUSES = ["admitted", "discharge_ready", "discharged"] as const;
export type AdmissionStatus = (typeof ADMISSION_STATUSES)[number];

export const DISCHARGE_TYPES = ["normal", "against_advice", "referred", "death"] as const;
export type DischargeType = (typeof DISCHARGE_TYPES)[number];

export const DOSE_STATUSES = ["given", "held", "refused", "missed"] as const;
export type DoseStatus = (typeof DOSE_STATUSES)[number];

export const LAB_ORDER_STATUSES = ["ordered", "collected", "resulted", "verified", "cancelled"] as const;
export type LabOrderStatus = (typeof LAB_ORDER_STATUSES)[number];

export const LAB_PRIORITIES = ["routine", "urgent"] as const;
export type LabPriority = (typeof LAB_PRIORITIES)[number];

export const RESULT_KINDS = ["number", "text", "choice"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];

export const RESULT_FLAGS = ["low", "normal", "high", "critical_low", "critical_high"] as const;
export type ResultFlag = (typeof RESULT_FLAGS)[number];

export const SERVICE_GROUPS = ["consultation", "procedure", "nursing", "consumable", "other"] as const;
export type ServiceGroup = (typeof SERVICE_GROUPS)[number];

export const CHARGE_KINDS = ["consultation", "service", "lab", "pharmacy", "bed"] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

export const CHARGE_STATUSES = ["open", "billed", "cancelled"] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

export const BILL_KINDS = ["opd", "lab", "pharmacy", "ipd"] as const;
export type BillKind = (typeof BILL_KINDS)[number];

export const BILL_STATUSES = ["issued", "cancelled"] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

/** Computed by the server from the balance. */
export const PAY_STATES = ["unpaid", "part_paid", "paid", "refund_due"] as const;
export type PayState = (typeof PAY_STATES)[number];

export const PAYMENT_KINDS = ["payment", "deposit", "refund"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_MODES = ["cash", "upi", "card", "bank"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_STATUSES = ["pending", "posted", "failed"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const TAX_RATES = [0, 5, 18, 40] as const;
export type TaxRate = (typeof TAX_RATES)[number];

export const STOCK_MOVE_KINDS = ["purchase", "sale", "return", "adjust", "expired"] as const;
export type StockMoveKind = (typeof STOCK_MOVE_KINDS)[number];

export const STOCK_FILTERS = ["all", "low", "out", "expiring", "expired"] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

export const ACCESS_VIEWS = ["chart", "consultation", "admission", "lab", "discharge", "print"] as const;
export type AccessView = (typeof ACCESS_VIEWS)[number];

/** 0 is Sunday. */
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/* ---------- Shared pieces ---------- */

export type Ref = { _id: string; name: string };

export type Allergy = { substance: string; reaction: string; severity: AllergySeverity };

/** Everything the wristband strip needs. Used wherever a patient appears. */
export type PatientBand = {
  _id: string;
  uhid: string;
  name: string;
  sex: Sex;
  /** Ready to print, for example "42 y", "8 m", "12 d". */
  age: string;
  phone: string;
  bloodGroup: BloodGroup | null;
  /** Null for roles that may not see allergies (reception, billing). */
  allergyStatus: AllergyStatus | null;
  allergies: Allergy[];
};

export type Addendum = { _id: string; text: string; by: Ref; at: string };

export type RxItem = {
  medicine: string | null;
  name: string;
  strength: string;
  form: MedicineForm;
  dose: string;
  route: Route;
  frequency: string;
  timing: string;
  durationDays: number | null;
  instructions: string;
};

export type AllergyWarning = { item: string; substance: string; reaction: string; severity: AllergySeverity };

/** Response of every allergy check. An empty list does not mean a medicine is safe. */
export type AllergyCheck = { allergyStatus: AllergyStatus; warnings: AllergyWarning[] };

/* ---------- Setup ---------- */

/** Shape of `Org.settings` for this product. Name, address, phone and GSTIN are on `Org`. */
export type HospitalSettings = {
  registrationNo: string;
  drugLicenceNo: string;
  printHeader: string;
  printFooter: string;
  privacyNotice: string;
  lateGraceMinutes: number;
  maxDiscountPct: number;
  labPayFirst: boolean;
  ipdMedicineTaxExempt: boolean;
  expiryAlertDays: number;
};

export type ScheduleBlock = { day: number; from: string; to: string };
export type DoctorLeave = { date: string; reason: string };

export type Doctor = {
  _id: string;
  name: string;
  user: Ref | null;
  qualification: string;
  department: string;
  regNo: string;
  regCouncil: string;
  tokenCode: string;
  room: string;
  opdFeePaise: number;
  followUpFeePaise: number;
  followUpDays: number;
  slotMinutes: number;
  schedule: ScheduleBlock[];
  leaves: DoctorLeave[];
  active: boolean;
};

export type Slot = { time: string; available: boolean; past: boolean };
export type SlotDay = { doctor: Ref; date: string; onLeave: boolean; leaveReason: string; slots: Slot[]; waiting: number };

export type Service = { _id: string; name: string; code: string; group: ServiceGroup; pricePaise: number; taxRate: TaxRate; active: boolean };

export type Bed = {
  _id: string;
  ward: string;
  label: string;
  status: BedStatus;
  note: string;
  occupant: { admission: string; ipdNo: string; patient: PatientBand; doctor: Ref; admittedAt: string; status: AdmissionStatus } | null;
};

export type Ward = {
  _id: string;
  name: string;
  type: WardType;
  floor: string;
  ratePaise: number;
  nurses: Ref[];
  active: boolean;
  bedCount: number;
};

export type WardBoard = { wards: (Ward & { beds: Bed[] })[]; counts: Record<BedStatus, number> };

/* ---------- Patients ---------- */

export type Patient = PatientBand & {
  dob: string | null;
  ageYears: number | null;
  altPhone: string;
  guardianName: string;
  address: string;
  city: string;
  pincode: string;
  /** Empty for roles without clinical access. */
  conditions: string[];
  messageConsent: boolean;
  noticeGivenAt: string | null;
  createdAt: string;
};

/** `restricted` means the doctor must give a reason before opening the chart. */
export type PatientRow = PatientBand & { city: string; lastVisitOn: string | null; admitted: boolean; restricted: boolean };

export type DuplicateMatch = { patient: PatientBand; reason: string };

export type PatientDesk = {
  patient: Patient;
  appointments: AppointmentRow[];
  admissions: AdmissionRow[];
  bills: BillRow[];
  openCharges: Charge[];
  balancePaise: number;
};

export type TimelineEntry =
  | { type: "consultation"; at: string; consultation: Consultation }
  | { type: "admission"; at: string; admission: AdmissionRow; discharge: DischargeSummary | null }
  | { type: "lab"; at: string; order: LabOrder }
  | { type: "vitals"; at: string; vitals: Vitals };

export type PatientChart = {
  patient: Patient;
  activeAdmission: AdmissionRow | null;
  latestVitals: Vitals | null;
  vitalsTrend: Vitals[];
  timeline: TimelineEntry[];
};

/* ---------- Appointments and queue ---------- */

export type AppointmentRow = {
  _id: string;
  patient: PatientBand;
  doctor: Ref;
  date: string;
  slot: string | null;
  walkIn: boolean;
  tokenNo: number | null;
  tokenLabel: string | null;
  priority: AppointmentPriority;
  status: AppointmentStatus;
  reason: string;
  isFollowUp: boolean;
  arrivedAt: string | null;
  startedAt: string | null;
  doneAt: string | null;
  hasVitals: boolean;
  hasPendingLab: boolean;
  feePaise: number;
  feePaid: boolean;
  /** Path for the public page, for example "/t/abc". */
  trackPath: string;
};

export type DoctorQueue = {
  doctor: Ref & { room: string; tokenCode: string };
  current: AppointmentRow | null;
  waiting: AppointmentRow[];
  onHold: AppointmentRow[];
  skipped: AppointmentRow[];
  booked: AppointmentRow[];
  doneCount: number;
};

export type QueueBoard = { date: string; doctors: DoctorQueue[] };

export type PublicTokenStatus = {
  hospitalName: string;
  hospitalPhone: string;
  /** First name only. */
  firstName: string;
  tokenLabel: string | null;
  doctorName: string;
  room: string;
  date: string;
  slot: string | null;
  status: AppointmentStatus;
  nowServing: string | null;
  ahead: number;
  /** Rough figure (people ahead x slot length), null when not waiting. */
  aboutMinutes: number | null;
  updatedAt: string;
};

export type PublicDisplay = {
  hospitalName: string;
  doctors: { name: string; room: string; nowServing: string | null; next: string[] }[];
  updatedAt: string;
};

export type FollowUpDue = {
  consultation: string;
  patient: PatientBand;
  doctor: Ref;
  followUpOn: string;
  booked: boolean;
  remindedAt: string | null;
};

/* ---------- Clinical ---------- */

export type Vitals = {
  _id: string;
  patient: string;
  appointment: string | null;
  admission: string | null;
  at: string;
  by: Ref;
  tempF: number | null;
  pulse: number | null;
  respRate: number | null;
  bpSys: number | null;
  bpDia: number | null;
  spo2: number | null;
  sugarMgDl: number | null;
  weightKg: number | null;
  heightCm: number | null;
  painScore: number | null;
  note: string;
  voided: { reason: string; by: Ref; at: string } | null;
};

export type Consultation = {
  _id: string;
  rxNo: string | null;
  appointment: string;
  patient: PatientBand;
  doctor: Ref & { qualification: string; department: string; regNo: string; regCouncil: string };
  date: string;
  complaint: string;
  history: string;
  examination: string;
  diagnoses: string[];
  items: RxItem[];
  advice: string;
  followUpOn: string | null;
  privateNote: string;
  status: NoteStatus;
  signedAt: string | null;
  allergyAck: { reason: string; at: string } | null;
  addenda: Addendum[];
  /** Send back as `version` when saving, so two devices cannot overwrite each other. */
  version: number;
};

export type ConsultScreen = {
  appointment: AppointmentRow;
  patient: Patient;
  consultation: Consultation;
  vitals: Vitals | null;
  labOrders: LabOrder[];
  past: Consultation[];
};

export type RxTemplate = { _id: string; name: string; diagnoses: string[]; items: RxItem[]; advice: string; updatedAt: string };

export type PrescriptionPrint = { consultation: Consultation; vitals: Vitals | null; labTests: string[]; settings: HospitalSettings };

/* ---------- Admissions ---------- */

export type AdmissionRow = {
  _id: string;
  ipdNo: string;
  patient: PatientBand;
  doctor: Ref;
  ward: Ref & { type: WardType };
  bed: { _id: string; label: string };
  admittedAt: string;
  dischargedAt: string | null;
  status: AdmissionStatus;
  dayCount: number;
  reason: string;
};

export type BedStay = { bed: string; bedLabel: string; ward: Ref; ratePaise: number; from: string; to: string | null };

export type Admission = AdmissionRow & {
  coDoctors: Ref[];
  provisionalDiagnosis: string;
  attendant: { name: string; phone: string; relation: string };
  stays: BedStay[];
  dischargeType: DischargeType | null;
  finalBill: string | null;
  depositPaise: number;
};

export type MedicationOrder = {
  _id: string;
  admission: string;
  medicine: string | null;
  name: string;
  dose: string;
  route: Route;
  /** Clock times "HH:mm". Empty when `asNeeded`. */
  times: string[];
  asNeeded: boolean;
  startOn: string;
  endOn: string | null;
  instructions: string;
  orderedBy: Ref;
  orderedAt: string;
  status: "active" | "stopped";
  stopped: { reason: string; by: Ref; at: string } | null;
};

export type Dose = {
  _id: string;
  order: string;
  date: string;
  /** Scheduled time, or null for an as-needed dose. */
  time: string | null;
  status: DoseStatus;
  givenAt: string;
  by: Ref;
  note: string;
};

/** One cell of the medication record. `dose` is null when nothing is recorded yet. */
export type DoseSlot = {
  order: MedicationOrder;
  date: string;
  time: string | null;
  state: "upcoming" | "due" | "overdue" | "recorded";
  dose: Dose | null;
};

export type ProgressNote = { _id: string; kind: "doctor" | "nurse"; text: string; by: Ref; at: string; addenda: Addendum[] };

export type DischargeSummary = {
  _id: string;
  admission: string;
  dischargeType: DischargeType;
  finalDiagnosis: string;
  presentingHistory: string;
  hospitalCourse: string;
  procedures: string;
  investigations: string;
  conditionAtDischarge: string;
  items: RxItem[];
  advice: string;
  followUpOn: string | null;
  status: NoteStatus;
  signedBy: (Ref & { regNo: string }) | null;
  signedAt: string | null;
  allergyAck: { reason: string; at: string } | null;
  addenda: Addendum[];
  version: number;
};

export type BedsideChart = {
  admission: Admission;
  patient: Patient;
  latestVitals: Vitals | null;
  vitals: Vitals[];
  orders: MedicationOrder[];
  /** Slots of the requested date, then as-needed orders with time null. */
  slots: DoseSlot[];
  notes: ProgressNote[];
  labOrders: LabOrder[];
  discharge: DischargeSummary | null;
};

export type DischargePrint = { admission: Admission; patient: Patient; summary: DischargeSummary; settings: HospitalSettings };

/** One patient card on the ward round list. */
export type RoundCard = {
  admission: AdmissionRow;
  latestVitals: Vitals | null;
  dueDoses: number;
  overdueDoses: number;
  newResults: number;
};

/* ---------- Lab ---------- */

export type LabRange = {
  sex: Sex | "any";
  ageFromDays: number;
  ageToDays: number;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  text: string;
};

export type LabParameter = { key: string; name: string; unit: string; kind: ResultKind; choices: string[]; decimals: number; ranges: LabRange[] };

export type LabTest = {
  _id: string;
  name: string;
  code: string;
  department: string;
  sampleType: string;
  pricePaise: number;
  parameters: LabParameter[];
  active: boolean;
};

export type LabTestOption = Pick<LabTest, "_id" | "name" | "code" | "sampleType" | "pricePaise">;

export type LabResult = {
  key: string;
  name: string;
  unit: string;
  kind: ResultKind;
  choices: string[];
  value: string | null;
  low: number | null;
  high: number | null;
  rangeText: string;
  flag: ResultFlag | null;
};

export type LabOrder = {
  _id: string;
  orderNo: string;
  patient: PatientBand;
  doctor: Ref | null;
  referredBy: string;
  appointment: string | null;
  admission: string | null;
  priority: LabPriority;
  clinicalNote: string;
  status: LabOrderStatus;
  tests: { test: string; name: string; sampleType: string; results: LabResult[] }[];
  hasAbnormal: boolean;
  hasCritical: boolean;
  orderedAt: string;
  sampleNo: string | null;
  collectedAt: string | null;
  collectedBy: Ref | null;
  resultedAt: string | null;
  resultedBy: Ref | null;
  verifiedAt: string | null;
  verifiedBy: Ref | null;
  seenAt: string | null;
  comment: string;
  revisions: { reason: string; by: Ref; at: string }[];
  paid: boolean;
  version: number;
};

export type LabReportPrint = { order: LabOrder; settings: HospitalSettings };

/* ---------- Pharmacy ---------- */

export type Medicine = {
  _id: string;
  name: string;
  generic: string;
  strength: string;
  form: MedicineForm;
  manufacturer: string;
  hsn: string;
  schedule: DrugSchedule;
  taxRate: TaxRate;
  unit: string;
  unitsPerPack: number;
  reorderUnits: number;
  rack: string;
  /** Words the allergy check also compares with, for example "penicillin". Set by the pharmacy. */
  allergyGroups: string[];
  active: boolean;
  stockUnits: number;
  nearestExpiry: string | null;
};

/** What a prescriber sees while searching. */
export type MedicineOption = Pick<Medicine, "_id" | "name" | "generic" | "strength" | "form" | "stockUnits">;

export type Batch = {
  _id: string;
  medicine: string;
  batchNo: string;
  expiry: string;
  qtyUnits: number;
  packMrpPaise: number;
  packCostPaise: number;
  unitsPerPack: number;
  receivedAt: string;
};

export type StockMove = {
  _id: string;
  kind: StockMoveKind;
  batchNo: string;
  /** Signed units. */
  units: number;
  reference: string;
  reason: string;
  by: Ref;
  at: string;
};

export type MedicineDetail = { medicine: Medicine; batches: Batch[]; moves: StockMove[] };

export type Supplier = { _id: string; name: string; phone: string; gstin: string; drugLicenceNo: string; address: string; active: boolean };

export type Purchase = {
  _id: string;
  purchaseNo: string;
  supplier: Ref;
  invoiceNo: string;
  invoiceOn: string;
  lines: {
    medicine: Ref;
    batchNo: string;
    expiry: string;
    packs: number;
    freePacks: number;
    unitsPerPack: number;
    packCostPaise: number;
    packMrpPaise: number;
    taxRate: TaxRate;
    totalPaise: number;
  }[];
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  by: Ref;
  createdAt: string;
};

export type SaleLine = {
  _id: string;
  medicine: Ref;
  schedule: DrugSchedule;
  batchNo: string;
  expiry: string;
  units: number;
  returnedUnits: number;
  packMrpPaise: number;
  unitsPerPack: number;
  taxRate: TaxRate;
  discountPaise: number;
  totalPaise: number;
};

export type Sale = {
  _id: string;
  saleNo: string;
  patient: PatientBand | null;
  customerName: string;
  customerPhone: string;
  prescriberName: string;
  consultation: string | null;
  admission: string | null;
  lines: SaleLine[];
  totalPaise: number;
  /** Null when the sale went to an inpatient running bill. */
  bill: string | null;
  payState: PayState | null;
  by: Ref;
  at: string;
};

export type PrescriptionToDispense = {
  consultation: string;
  rxNo: string;
  patient: PatientBand;
  doctor: Ref;
  signedAt: string;
  items: (RxItem & { stockUnits: number | null })[];
  dispensed: boolean;
};

/* ---------- Billing ---------- */

export type Charge = {
  _id: string;
  patient: string;
  admission: string | null;
  kind: ChargeKind;
  name: string;
  qty: number;
  unitPaise: number;
  taxRate: TaxRate;
  taxPaise: number;
  /** Includes tax. Negative for returns. */
  totalPaise: number;
  date: string;
  status: ChargeStatus;
  by: Ref | null;
};

export type BillLine = {
  _id: string;
  kind: ChargeKind;
  name: string;
  hsn: string;
  batchNo: string;
  expiry: string;
  qty: number;
  creditedQty: number;
  unitPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxRate: TaxRate;
  taxPaise: number;
  totalPaise: number;
};

export type BillRow = {
  _id: string;
  billNo: string;
  kind: BillKind;
  patient: PatientBand | null;
  customerName: string;
  date: string;
  totalPaise: number;
  /** Positive: still to collect. Negative: to give back. */
  balancePaise: number;
  payState: PayState;
  status: BillStatus;
};

export type Bill = BillRow & {
  admission: { _id: string; ipdNo: string } | null;
  lines: BillLine[];
  subtotalPaise: number;
  discountPaise: number;
  discountReason: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  creditedPaise: number;
  depositAppliedPaise: number;
  /** Includes the applied deposit. */
  paidPaise: number;
  refundedPaise: number;
  credits: { _id: string; creditNo: string; amountPaise: number; reason: string; by: Ref; at: string }[];
  payments: Payment[];
  cancelReason: string;
  by: Ref;
  createdAt: string;
};

export type BillPrint = { bill: Bill; settings: HospitalSettings };

export type Payment = {
  _id: string;
  receiptNo: string;
  kind: PaymentKind;
  status: PaymentStatus;
  mode: PaymentMode;
  amountPaise: number;
  reference: string;
  reason: string;
  bill: { _id: string; billNo: string } | null;
  admission: { _id: string; ipdNo: string } | null;
  patientName: string;
  by: Ref;
  at: string;
};

export type ReceiptPrint = { payment: Payment; settings: HospitalSettings };

export type RunningBill = {
  admission: AdmissionRow;
  /** Bed days are calculated until the final bill, so they have no _id. */
  bedDays: { date: string; ward: string; bedLabel: string; ratePaise: number; taxPaise: number; totalPaise: number }[];
  charges: Charge[];
  byKind: { kind: ChargeKind; totalPaise: number }[];
  totalPaise: number;
  depositPaise: number;
  /** Total less deposit. Negative means deposit left over. */
  balancePaise: number;
  deposits: Payment[];
  finalBill: string | null;
};

/* ---------- Role homes ---------- */

export type DoctorHome = { queue: DoctorQueue; rounds: RoundCard[]; unseenResults: LabOrder[]; drafts: { appointment: string; patient: PatientBand; date: string }[] };

export type NurseHome = {
  wards: Ref[];
  rounds: RoundCard[];
  dueNow: (DoseSlot & { admission: AdmissionRow })[];
  vitalsWaiting: AppointmentRow[];
};

export type ReceptionHome = {
  board: QueueBoard;
  beds: Record<BedStatus, number>;
  followUps: FollowUpDue[];
  readyToDischarge: AdmissionRow[];
};

export type BillingHome = {
  collections: CollectionReport;
  openPatients: { patient: PatientBand; chargeCount: number; totalPaise: number }[];
  dueBills: BillRow[];
  readyToBill: AdmissionRow[];
  pendingPayments: Payment[];
};

export type PharmacyHome = {
  prescriptions: PrescriptionToDispense[];
  salesTodayPaise: number;
  salesTodayCount: number;
  low: Medicine[];
  expiring: (Batch & { medicineName: string })[];
};

export type LabHome = { counts: Record<LabOrderStatus, number>; toCollect: LabOrder[]; toResult: LabOrder[]; toVerify: LabOrder[] };

export type AdminHome = {
  today: { opd: number; admitted: number; discharged: number; netCollectedPaise: number; duePaise: number };
  beds: Record<BedStatus, number>;
  collectionTrend: { date: string; netPaise: number }[];
  opdTrend: { date: string; visits: number }[];
  doctorsToday: { doctor: Ref; waiting: number; done: number; averageWaitMinutes: number | null }[];
  attention: { label: string; count: number; href: string }[];
};

/* ---------- Reports ---------- */

export type CollectionReport = {
  from: string;
  to: string;
  byMode: { mode: PaymentMode; receivedPaise: number; refundedPaise: number; netPaise: number }[];
  byUser: { user: Ref; netPaise: number }[];
  byDay: { date: string; netPaise: number }[];
  receivedPaise: number;
  depositsPaise: number;
  refundedPaise: number;
  /** payments + deposits - refunds, and equal to the sum of byMode. */
  netPaise: number;
};

export type RevenueReport = {
  from: string;
  to: string;
  byKind: { kind: BillKind; bills: number; totalPaise: number; creditedPaise: number; netPaise: number }[];
  byDoctor: { doctor: Ref; visits: number; netPaise: number }[];
  tax: { taxRate: TaxRate; taxablePaise: number; cgstPaise: number; sgstPaise: number }[];
  netPaise: number;
  duePaise: number;
};

export type OpdReport = {
  from: string;
  to: string;
  byDay: { date: string; visits: number; newPatients: number; noShows: number }[];
  byDoctor: { doctor: Ref; visits: number; walkIns: number; followUps: number; noShows: number; averageWaitMinutes: number | null }[];
};

export type OccupancyReport = {
  from: string;
  to: string;
  byDay: { date: string; occupied: number; beds: number }[];
  byWard: { ward: Ref; bedDays: number; availableBedDays: number; percent: number }[];
  admissions: number;
  discharges: number;
  averageStayDays: number | null;
};

export type StockReport = {
  stockCostPaise: number;
  stockMrpPaise: number;
  expired: (Batch & { medicineName: string })[];
  expiring: (Batch & { medicineName: string })[];
  low: Medicine[];
};

export type H1Entry = {
  at: string;
  saleNo: string;
  patientName: string;
  prescriberName: string;
  prescriberAddress: string;
  medicine: string;
  batchNo: string;
  units: number;
};

export type AccessEntry = {
  _id: string;
  at: string;
  user: Ref;
  roleName: string;
  patient: { _id: string; uhid: string; name: string };
  view: AccessView;
  /** Set when the user opened a patient outside their own list. */
  reason: string;
};
