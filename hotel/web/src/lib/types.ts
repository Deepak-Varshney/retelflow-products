// Response types for docs/CONTRACT.md. Base types (Me, Org, Role, User, Paged<T>) live in base-types.ts.
// Day = "YYYY-MM-DD" in IST. Moment = ISO date string. All *Paise fields are integers.

export type Id = string;
export type Day = string;
export type Moment = string;

export type Ref = { _id: Id; name: string };

// ---------- Lists used by the UI ----------

export const ROLE_KEYS = ["owner", "manager", "front_desk", "accounts", "housekeeping_lead", "housekeeper", "maintenance", "kitchen"] as const;
export type HotelRoleKey = (typeof ROLE_KEYS)[number];

export const HK_STATES = ["dirty", "cleaning", "clean", "inspected"] as const;
export type HkState = (typeof HK_STATES)[number];

/** What one room looks like at a glance. Computed by the server, never stored. */
export const ROOM_STATES = ["vacant_dirty", "vacant_cleaning", "vacant_ready", "occupied_dirty", "occupied_cleaning", "occupied_ready", "blocked"] as const;
export type RoomState = (typeof ROOM_STATES)[number];

export const TASK_TYPES = ["departure", "stayover", "touch_up", "deep"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ["todo", "doing", "done", "skipped"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const SKIP_REASONS = ["do_not_disturb", "refused", "guest_inside", "other"] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export const MEAL_PLANS = ["EP", "CP", "MAP", "AP"] as const;
export type MealPlan = (typeof MEAL_PLANS)[number];

export const RULE_KINDS = ["fixed", "percent", "amount"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const CANCEL_FEES = ["none", "first_night", "percent", "full"] as const;
export type CancelFee = (typeof CANCEL_FEES)[number];

export const SOURCES = ["walk_in", "phone", "whatsapp", "website", "ota", "agent", "company", "other"] as const;
export type Source = (typeof SOURCES)[number];

export const RESERVATION_STATUSES = ["confirmed", "in_house", "completed", "cancelled"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const STAY_STATUSES = ["booked", "in_house", "checked_out", "cancelled", "no_show"] as const;
export type StayStatus = (typeof STAY_STATUSES)[number];

export const BILLING_MODES = ["each", "master"] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const CHARGE_KINDS = [
  "room", "early_check_in", "late_check_out", "food", "laundry", "transport", "minibar", "damage", "other", "cancellation", "no_show",
] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

/** Kinds a person can post by hand. The rest are created by the server. */
export const MANUAL_CHARGE_KINDS = ["laundry", "transport", "minibar", "damage", "other"] as const;
export type ManualChargeKind = (typeof MANUAL_CHARGE_KINDS)[number];

export const TAX_CODES = ["room", "food", "service", "none"] as const;
export type TaxCode = (typeof TAX_CODES)[number];

export const PAYMENT_METHODS = ["cash", "upi", "card", "bank", "cheque", "credit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_KINDS = ["deposit", "payment", "refund"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const FOLIO_TYPES = ["stay", "split", "master"] as const;
export type FolioType = (typeof FOLIO_TYPES)[number];

export const INVOICE_KINDS = ["tax_invoice", "bill", "credit_note"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export const ID_TYPES = ["aadhaar", "passport", "driving_licence", "voter_id", "other"] as const;
export type IdType = (typeof ID_TYPES)[number];

export const GUEST_TAGS = ["vip", "regular", "company", "watch"] as const;
export type GuestTag = (typeof GUEST_TAGS)[number];

export const VISIT_PURPOSES = ["tourism", "business", "employment", "medical", "student", "conference", "other"] as const;
export type VisitPurpose = (typeof VISIT_PURPOSES)[number];

export const TICKET_CATEGORIES = ["electrical", "plumbing", "ac", "tv_wifi", "furniture", "lock", "civil", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ["low", "normal", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = ["open", "in_progress", "waiting", "repaired", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const REQUEST_CATEGORIES = ["towels", "water", "cleaning", "laundry", "repair", "wake_up", "luggage", "late_check_out", "other"] as const;
export type RequestCategory = (typeof REQUEST_CATEGORIES)[number];

export const REQUEST_STATUSES = ["open", "accepted", "done", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const ORDER_TYPES = ["room_service", "restaurant"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = ["placed", "preparing", "ready", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DIETS = ["veg", "egg", "non_veg"] as const;
export type Diet = (typeof DIETS)[number];

/** Plain-English label for every value above. Use LABELS[value] rather than formatting keys on screen. */
export const LABELS: Record<string, string> = {
  owner: "Owner", manager: "Manager", front_desk: "Front desk", accounts: "Accounts", housekeeping_lead: "Housekeeping lead", housekeeper: "Housekeeper",
  maintenance: "Maintenance", kitchen: "Kitchen",
  dirty: "Dirty", cleaning: "Cleaning", clean: "Clean", inspected: "Inspected",
  vacant_dirty: "Vacant, dirty", vacant_cleaning: "Vacant, cleaning", vacant_ready: "Ready", occupied_dirty: "Occupied, dirty",
  occupied_cleaning: "Occupied, cleaning", occupied_ready: "Occupied", blocked: "Blocked",
  departure: "Departure clean", stayover: "Stay-over clean", touch_up: "Touch up", deep: "Deep clean",
  todo: "To do", doing: "In progress", done: "Done", skipped: "Skipped",
  do_not_disturb: "Do not disturb", refused: "Guest refused", guest_inside: "Guest inside",
  EP: "Room only", CP: "With breakfast", MAP: "Breakfast and one meal", AP: "All meals",
  fixed: "Fixed price", percent: "Percent", amount: "Add or subtract",
  none: "None", first_night: "First night", full: "Full stay",
  walk_in: "Walk-in", phone: "Phone", whatsapp: "WhatsApp", website: "Website", ota: "OTA", agent: "Travel agent", company: "Company", other: "Other",
  confirmed: "Confirmed", in_house: "In house", completed: "Completed", cancelled: "Cancelled",
  booked: "Booked", checked_out: "Checked out", no_show: "No-show",
  each: "Each room pays", master: "One bill for the group",
  room: "Room", early_check_in: "Early check-in", late_check_out: "Late check-out", food: "Food", laundry: "Laundry", transport: "Transport",
  minibar: "Minibar", damage: "Damage", cancellation: "Cancellation fee", service: "Other services",
  cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer", cheque: "Cheque", credit: "Pay later (company or OTA)",
  deposit: "Deposit", payment: "Payment", refund: "Refund",
  stay: "Room bill", split: "Split bill", tax_invoice: "Tax invoice", bill: "Bill", credit_note: "Credit note",
  aadhaar: "Aadhaar", passport: "Passport", driving_licence: "Driving licence", voter_id: "Voter ID",
  vip: "VIP", regular: "Regular", watch: "Needs attention",
  tourism: "Tourism", business: "Business", employment: "Employment", medical: "Medical", student: "Student", conference: "Conference",
  electrical: "Electrical", plumbing: "Plumbing", ac: "AC", tv_wifi: "TV and Wi-Fi", furniture: "Furniture", lock: "Lock", civil: "Civil",
  low: "Low", normal: "Normal", urgent: "Urgent",
  open: "Open", in_progress: "In progress", waiting: "Waiting for parts", repaired: "Repaired", closed: "Closed", accepted: "Accepted",
  towels: "Towels", water: "Water", repair: "Repair", wake_up: "Wake-up call", luggage: "Luggage",
  room_service: "Room service", restaurant: "Restaurant",
  placed: "New", preparing: "Preparing", ready: "Ready", delivered: "Delivered",
  veg: "Veg", egg: "Contains egg", non_veg: "Non-veg",
};

// ---------- Settings, tax ----------

export type TaxSlab = { uptoPaise: number | null; rateBps: number };

export type TaxRule = { _id: Id; code: TaxCode; name: string; sac: string; from: Day; slabs: TaxSlab[] };

/** Shape of me.org.settings. Name, address, phone, email, state and GSTIN live on Org itself. */
export type HotelSettings = {
  legalName: string;
  invoicePrefix: string;
  roundToRupee: boolean;
  checkInTime: string;
  checkOutTime: string;
  weekendDays: number[];
  earlyCheckInPaise: number;
  lateCheckOutPaise: number;
  requireInspection: boolean;
  deskDiscountMaxBps: number;
  idRetentionDays: number;
  autoAuditTime: string | null;
  guestPage: { enabled: boolean; ordering: boolean; wifiName: string; wifiPassword: string; upiId: string; houseRules: string; breakfastTime: string };
};

export type HotelDay = { businessDate: Day; auditDue: boolean };

// ---------- Rooms ----------

export type RoomType = {
  _id: Id;
  name: string;
  code: string;
  description: string;
  amenities: string[];
  baseOccupancy: number;
  maxOccupancy: number;
  basePaise: number;
  weekendPaise: number;
  extraAdultPaise: number;
  extraChildPaise: number;
  sort: number;
  active: boolean;
  roomCount: number;
};

export type Room = {
  _id: Id;
  number: string;
  floor: string;
  type: { _id: Id; name: string; code: string };
  hk: HkState;
  state: RoomState;
  occupied: boolean;
  note: string;
  active: boolean;
};

export type RoomBlock = {
  _id: Id;
  room: { _id: Id; number: string };
  from: Day;
  to: Day;
  reason: string;
  ticket: Id | null;
  status: "active" | "released";
  createdBy: Ref;
  createdAt: Moment;
};

// ---------- Rates ----------

export type RatePlan = {
  _id: Id;
  code: string;
  name: string;
  mealPlan: MealPlan;
  mealAdultPaise: number;
  mealChildPaise: number;
  freeCancelHours: number;
  cancelFee: CancelFee;
  cancelFeeBps: number;
  noShowFee: CancelFee;
  noShowFeeBps: number;
  isDefault: boolean;
  active: boolean;
};

export type RateRule = {
  _id: Id;
  name: string;
  roomTypes: Ref[];
  from: Day;
  to: Day;
  weekdays: number[];
  kind: RuleKind;
  /** paise for fixed and amount, basis points for percent. amount and percent may be negative. */
  value: number;
  minNights: number;
  priority: number;
  active: boolean;
};

export type RateCell = { date: Day; pricePaise: number; ruleId: Id | null; ruleName: string | null; minNights: number; free: number };
export type RateCalendar = { from: Day; days: number; rows: { type: Ref; total: number; cells: RateCell[] }[] };

export type NightPrice = {
  date: Day;
  roomPaise: number;
  extraPaise: number;
  mealPaise: number;
  discountPaise: number;
  taxablePaise: number;
  rateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  source: "rack" | "rule" | "manual";
};

export type QuoteLine = {
  type: Ref;
  ratePlan: Ref;
  adults: number;
  children: number;
  infants: number;
  nights: NightPrice[];
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
};
export type Quote = { checkIn: Day; checkOut: Day; nights: number; lines: QuoteLine[]; taxablePaise: number; taxPaise: number; totalPaise: number };

export type AvailabilityRow = {
  type: Ref & { code: string; baseOccupancy: number; maxOccupancy: number };
  /** Rooms free for every night of the requested dates. */
  free: number;
  /** Lowest free count on any single night. Higher than `free` means bookings could be rearranged. */
  freeAnyNight: number;
  rooms: { _id: Id; number: string; floor: string; state: RoomState }[];
  minNights: number;
  fromPaise: number;
};
export type Availability = { checkIn: Day; checkOut: Day; nights: number; rows: AvailabilityRow[] };

// ---------- Guests ----------

export type GuestBrief = { _id: Id; name: string; phone: string; tags: GuestTag[] };

export type Guest = GuestBrief & {
  email: string;
  nationality: string;
  gender: "male" | "female" | "other" | "";
  address: string;
  city: string;
  stateName: string;
  company: string;
  gstin: string;
  preferences: string;
  notes: string;
  /** null when no ID is saved, or when the caller has no identity:read. */
  identity: { type: IdType; last4: string; verifiedAt: Moment | null } | null;
  stays: number;
  nights: number;
  lastStay: Day | null;
  createdAt: Moment;
};

export type GuestStayRow = { _id: Id; reservationNumber: string; roomNumber: string; typeName: string; checkIn: Day; checkOut: Day; status: StayStatus; totalPaise: number };
export type GuestDetail = Guest & { spentPaise: number; history: GuestStayRow[] };

/** Only from GET /guests/:id/identity. Each read is logged. */
export type GuestIdentity = { type: IdType; number: string; last4: string; expiry: Day | null; country: string; verifiedAt: Moment | null; verifiedBy: Ref | null };

export type ForeignReport = {
  _id: Id;
  stay: Id;
  guest: GuestBrief & { nationality: string };
  roomNumber: string;
  passportLast4: string;
  visaNumber: string;
  visaType: string;
  oci: boolean;
  arrivedFrom: string;
  arrivedAt: Moment;
  purpose: VisitPurpose;
  previousStay: string;
  contactPhone: string;
  contactEmail: string;
  remarks: string;
  arrivalDueAt: Moment;
  arrivalFiledAt: Moment | null;
  arrivalReference: string;
  departedAt: Moment | null;
  nextDestination: string;
  departureDueAt: Moment | null;
  departureFiledAt: Moment | null;
  overdue: boolean;
};

// ---------- Reservations and stays ----------

export type StayRow = {
  _id: Id;
  reservation: Id;
  reservationNumber: string;
  groupName: string;
  guest: GuestBrief;
  room: { _id: Id; number: string; state: RoomState };
  type: Ref;
  checkIn: Day;
  checkOut: Day;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  status: StayStatus;
  mealPlan: MealPlan;
  source: Source;
  eta: string;
  /** Posted charges plus nights still to post, less payments, on the room's own bills. */
  balancePaise: number;
  notes: string;
};

export type ReservationRow = {
  _id: Id;
  number: string;
  groupName: string;
  guest: GuestBrief;
  source: Source;
  sourceRef: string;
  status: ReservationStatus;
  checkIn: Day;
  checkOut: Day;
  rooms: number;
  roomNumbers: string[];
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  createdAt: Moment;
};

export type ReservationDetail = ReservationRow & {
  billing: BillingMode;
  notes: string;
  company: string;
  stays: StayRow[];
  masterFolio: FolioBrief | null;
  createdBy: Ref | null;
};

export type StayDetail = StayRow & {
  ratePlan: Ref;
  billing: BillingMode;
  extraBeds: number;
  roomLocked: boolean;
  nightPrices: NightPrice[];
  occupants: Guest[];
  checkedInAt: Moment | null;
  checkedOutAt: Moment | null;
  cancelledAt: Moment | null;
  cancelReason: string;
  folios: FolioBrief[];
  masterFolio: FolioBrief | null;
  foreignReports: Id[];
  guestUrl: string | null;
  whatsappUrl: string | null;
  timeline: { at: Moment; text: string; by: string }[];
};

export type FeePreview = {
  feeTaxablePaise: number;
  feeTaxPaise: number;
  feeTotalPaise: number;
  paidPaise: number;
  /** Positive: give back to the guest. Negative: still to collect. */
  refundPaise: number;
  rule: string;
};

export type CheckOutPreview = {
  stay: StayRow;
  folios: Folio[];
  /** Nights that check-out will post now, already included in the totals below. */
  unpostedNights: NightPrice[];
  lateCheckOut: { applies: boolean; feePaise: number };
  openOrders: { _id: Id; number: string }[];
  duePaise: number;
  masterDuePaise: number;
  isLastOfGroup: boolean;
};

export type OrderRoom = { stay: Id; roomNumber: string; guestName: string; mealPlan: MealPlan };

export type MoveOption = { room: { _id: Id; number: string; floor: string; state: RoomState }; type: Ref; sameType: boolean };

// ---------- Calendar ----------

/** start and nights are cut to the requested window. Lengths are whole nights, so a bar spans `nights` columns from `start`. */
export type CalendarBar =
  | { kind: "stay"; id: Id; reservation: Id; start: Day; nights: number; checkIn: Day; checkOut: Day; guestName: string; groupName: string; status: "booked" | "in_house" | "checked_out"; duePaise: number; source: Source; roomLocked: boolean }
  | { kind: "block"; id: Id; start: Day; nights: number; from: Day; to: Day; reason: string };

export type Calendar = {
  from: Day;
  days: number;
  businessDate: Day;
  summary: { date: Day; sold: number; blocked: number; free: number; total: number }[];
  groups: { type: Ref; rooms: { _id: Id; number: string; floor: string; state: RoomState; bars: CalendarBar[] }[] }[];
};

// ---------- Folio, payments, invoices ----------

export type BillTo = { name: string; company: string; gstin: string; address: string; stateName: string; stateCode: string };

export type Totals = {
  /** Before discount and tax. */
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  /** Already inside totalPaise. Can be negative. */
  roundOffPaise: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
};

export type FolioBrief = { _id: Id; label: string; type: FolioType; status: "open" | "closed"; totalPaise: number; paidPaise: number; balancePaise: number; invoice: Id | null };

export type Charge = {
  _id: Id;
  folio: Id;
  stay: Id | null;
  roomNumber: string;
  businessDate: Day;
  kind: ChargeKind;
  description: string;
  parts: { label: string; amountPaise: number }[];
  qty: number;
  unitPaise: number;
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  sac: string;
  rateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  status: "posted" | "void";
  voidReason: string;
  invoice: Id | null;
  createdBy: Ref | null;
  createdAt: Moment;
};

export type Payment = {
  _id: Id;
  number: string;
  folio: Id;
  reservationNumber: string;
  guestName: string;
  roomNumber: string;
  kind: PaymentKind;
  method: PaymentMethod;
  /** Always positive. kind "refund" is money going out. */
  amountPaise: number;
  reference: string;
  dueFrom: string;
  clearedAt: Moment | null;
  clearedMethod: Exclude<PaymentMethod, "credit"> | null;
  businessDate: Day;
  status: "recorded" | "void";
  voidReason: string;
  createdBy: Ref | null;
  createdAt: Moment;
};

export type Folio = FolioBrief & {
  reservation: { _id: Id; number: string; groupName: string };
  stay: { _id: Id; roomNumber: string; checkIn: Day; checkOut: Day; status: StayStatus; guestName: string } | null;
  billTo: BillTo;
  totals: Totals;
  charges: Charge[];
  payments: Payment[];
  /** Nights of the stay not yet posted, for the "expected at check-out" line. */
  upcoming: { nights: number; totalPaise: number };
};

export type InvoiceLine = { date: Day; description: string; sac: string; qty: number; unitPaise: number; discountPaise: number; taxablePaise: number; rateBps: number; cgstPaise: number; sgstPaise: number; totalPaise: number };

export type InvoiceRow = {
  _id: Id;
  number: string;
  kind: InvoiceKind;
  status: "issued" | "cancelled";
  date: Day;
  folio: Id;
  guestName: string;
  roomNumber: string;
  gstin: string;
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  againstNumber: string;
};

export type Invoice = InvoiceRow & {
  issuedAt: Moment;
  seller: { legalName: string; address: string; stateName: string; stateCode: string; gstin: string; phone: string; email: string };
  billTo: BillTo;
  placeOfSupply: string;
  stay: { checkIn: Day; checkOut: Day; reservationNumber: string } | null;
  lines: InvoiceLine[];
  taxSummary: { sac: string; rateBps: number; taxablePaise: number; cgstPaise: number; sgstPaise: number }[];
  totals: Totals;
  payments: { date: Day; method: PaymentMethod; kind: PaymentKind; amountPaise: number; reference: string }[];
  amountInWords: string;
  reason: string;
};

// ---------- Housekeeping, maintenance, requests ----------

export type HkRoom = {
  _id: Id;
  number: string;
  floor: string;
  typeName: string;
  hk: HkState;
  state: RoomState;
  note: string;
  task: { _id: Id; type: TaskType; status: TaskStatus; assignee: Ref | null; startedAt: Moment | null; doneAt: Moment | null; skipReason: SkipReason | null; note: string } | null;
  arrivingToday: boolean;
  departingToday: boolean;
  eta: string;
  /** People in the room now, or arriving next. */
  people: { adults: number; children: number; extraBeds: number } | null;
  openTickets: number;
  blockedUntil: Day | null;
};

export type HkMine = { date: Day; done: number; total: number; next: Id | null; rooms: HkRoom[] };

export type HkBoard = {
  date: Day;
  counts: { dirty: number; cleaning: number; clean: number; inspected: number; blocked: number; skipped: number };
  staff: (Ref & { assigned: number; done: number })[];
  rooms: HkRoom[];
};

export type Ticket = {
  _id: Id;
  number: string;
  room: { _id: Id; number: string } | null;
  area: string;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  detail: string;
  status: TicketStatus;
  assignee: Ref | null;
  block: { _id: Id; from: Day; to: Day } | null;
  reportedBy: string;
  createdAt: Moment;
  repairedAt: Moment | null;
};
export type TicketDetail = Ticket & { log: { at: Moment; by: string; text: string; status: TicketStatus | null }[] };

export type GuestRequest = {
  _id: Id;
  stay: Id;
  roomNumber: string;
  guestName: string;
  category: RequestCategory;
  text: string;
  status: RequestStatus;
  source: "guest" | "staff";
  handler: Ref | null;
  createdAt: Moment;
  doneAt: Moment | null;
};

// ---------- Orders ----------

export type MenuItem = { _id: Id; name: string; category: string; description: string; pricePaise: number; diet: Diet; available: boolean; sort: number };

export type Order = {
  _id: Id;
  number: string;
  type: OrderType;
  stay: Id;
  roomNumber: string;
  guestName: string;
  items: { menuItem: Id; name: string; qty: number; pricePaise: number; diet: Diet; note: string }[];
  note: string;
  status: OrderStatus;
  source: "guest" | "staff";
  subtotalPaise: number;
  charge: Id | null;
  cancelReason: string;
  createdAt: Moment;
  readyAt: Moment | null;
  deliveredAt: Moment | null;
};

// ---------- Homes ----------

export type RoomCounts = { total: number; occupied: number; ready: number; dirty: number; cleaning: number; blocked: number };

export type FrontDeskHome = {
  businessDate: Day;
  auditDue: boolean;
  rooms: RoomCounts;
  arrivals: StayRow[];
  departures: StayRow[];
  inHouse: StayRow[];
  requests: GuestRequest[];
  foreignPending: number;
};

export type ManagerHome = {
  businessDate: Day;
  auditDue: boolean;
  rooms: RoomCounts;
  attention: { key: string; text: string; count: number; href: string }[];
  today: { arrivals: number; arrived: number; departures: number; departed: number; collectedPaise: number };
  week: { date: Day; sold: number; available: number; revenuePaise: number }[];
  team: { name: string; roleName: string; text: string }[];
  recent: { at: Moment; text: string; by: string }[];
};

export type OwnerHome = {
  businessDate: Day;
  occupancyBps: number;
  sold: number;
  available: number;
  adrPaise: number;
  revparPaise: number;
  todayRevenuePaise: number;
  collected: { method: PaymentMethod; amountPaise: number }[];
  collectedPaise: number;
  outstandingPaise: number;
  monthRevenuePaise: number;
  lastMonthSameDaysPaise: number;
  trend: { date: Day; occupancyBps: number; revenuePaise: number }[];
  next7: { date: Day; sold: number; available: number }[];
  watch: { key: string; text: string; amountPaise: number | null; href: string }[];
};

export type AccountsHome = {
  businessDate: Day;
  collected: { method: PaymentMethod; inPaise: number; outPaise: number }[];
  netPaise: number;
  dueToday: StayRow[];
  toRefund: { folio: Id; reservationNumber: string; guestName: string; amountPaise: number }[];
  receivables: { count: number; totalPaise: number; oldest: Day | null };
  recentInvoices: InvoiceRow[];
};

export type KitchenHome = { orders: Order[]; doneToday: number };

// ---------- Night audit, reports ----------

export type DaySnapshot = {
  date: Day;
  total: number;
  blocked: number;
  available: number;
  sold: number;
  arrivals: number;
  departures: number;
  noShows: number;
  cancellations: number;
  occupancyBps: number;
  adrPaise: number;
  revparPaise: number;
  roomRevenuePaise: number;
  mealRevenuePaise: number;
  foodRevenuePaise: number;
  otherRevenuePaise: number;
  taxPaise: number;
  collectedPaise: number;
  refundedPaise: number;
};

export type NightAuditPreview = {
  businessDate: Day;
  nextDate: Day;
  canRun: boolean;
  tooEarly: boolean;
  running: boolean;
  pendingArrivals: StayRow[];
  overdueDepartures: StayRow[];
  openOrders: Order[];
  toPost: { stay: Id; roomNumber: string; guestName: string; totalPaise: number }[];
  toPostPaise: number;
  snapshot: DaySnapshot;
};

export type NightAudit = {
  _id: Id;
  businessDate: Day;
  status: "running" | "done";
  auto: boolean;
  by: Ref | null;
  startedAt: Moment;
  finishedAt: Moment | null;
  posted: number;
  noShows: number;
  snapshot: DaySnapshot | null;
};

export type OccupancyReport = { from: Day; to: Day; totals: Omit<DaySnapshot, "date">; days: DaySnapshot[]; bySource: { source: Source; nights: number; revenuePaise: number }[]; byType: { type: Ref; nights: number; available: number; revenuePaise: number }[] };

export type CollectionsReport = {
  from: Day;
  to: Day;
  byMethod: { method: PaymentMethod; inPaise: number; outPaise: number; netPaise: number; count: number }[];
  byUser: { user: Ref; inPaise: number; outPaise: number; cashNetPaise: number }[];
  days: { date: Day; inPaise: number; outPaise: number }[];
  /** Money received. Excludes "credit", which counts on the day it is cleared, under clearedMethod. */
  netPaise: number;
  creditGivenPaise: number;
};

export type TaxReport = {
  from: Day;
  to: Day;
  rows: { sac: string; code: TaxCode; rateBps: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; totalPaise: number }[];
  totals: { taxablePaise: number; cgstPaise: number; sgstPaise: number; totalPaise: number; creditNotesPaise: number };
  invoices: InvoiceRow[];
  highestRoomValuePaise: number;
};

export type ReceivablesReport = { totalPaise: number; items: Payment[] };

// ---------- Guest page, no login ----------

export type GuestPage = {
  hotel: { name: string; phone: string; address: string; checkInTime: string; checkOutTime: string };
  status: "booked" | "in_house" | "checked_out";
  guestFirstName: string;
  reservationNumber: string;
  roomNumber: string | null;
  typeName: string;
  checkIn: Day;
  checkOut: Day;
  nights: number;
  adults: number;
  children: number;
  mealPlan: MealPlan;
  eta: string;
  detailsDone: boolean;
  wifi: { name: string; password: string } | null;
  breakfastTime: string;
  houseRules: string;
  orderingOn: boolean;
  bill: {
    /** null when the group's organiser pays for the room. */
    expectedPaise: number | null;
    totalPaise: number;
    paidPaise: number;
    balancePaise: number;
    lines: { date: Day; description: string; totalPaise: number }[];
    payments: { date: Day; method: PaymentMethod; kind: PaymentKind; amountPaise: number }[];
    upiUrl: string | null;
    invoices: { number: string; totalPaise: number }[];
  };
  requests: { _id: Id; category: RequestCategory; text: string; status: RequestStatus; createdAt: Moment }[];
  orders: { _id: Id; number: string; status: OrderStatus; subtotalPaise: number; createdAt: Moment }[];
};

export type GuestMenu = { hotelName: string; categories: { name: string; items: MenuItem[] }[] };
