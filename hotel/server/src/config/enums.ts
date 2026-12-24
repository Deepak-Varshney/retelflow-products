// The same lists as web/src/lib/types.ts. Keep the two in step.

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
