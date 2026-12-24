import type { Tone } from "@/components/kit/layout";

/**
 * The colour each status value uses everywhere. Unlisted values are neutral.
 * "danger" is only for an allergy, a critical result or an overdue dose, so money and
 * stock problems use "warning".
 */
export const STATUS_TONES: Record<string, Tone> = {
  // Base
  active: "success",
  inactive: "default",
  sent: "success",
  recorded: "default",
  failed: "warning",

  // Queue
  booked: "default",
  waiting: "info",
  in_consult: "brand",
  on_hold: "warning",
  skipped: "warning",
  done: "success",
  cancelled: "default",
  no_show: "default",
  senior: "info",
  emergency: "warning",

  // Clinical
  draft: "warning",
  signed: "success",
  not_asked: "warning",
  none_known: "default",
  listed: "danger",
  severe: "danger",

  // Doses
  upcoming: "default",
  due: "brand",
  overdue: "danger",
  given: "success",
  held: "warning",
  refused: "warning",
  missed: "warning",
  stopped: "default",

  // Beds and stays
  free: "success",
  occupied: "brand",
  cleaning: "warning",
  blocked: "default",
  admitted: "brand",
  discharge_ready: "warning",
  discharged: "default",
  against_advice: "warning",
  referred: "info",

  // Lab
  ordered: "default",
  collected: "info",
  resulted: "warning",
  verified: "success",
  urgent: "warning",
  high: "warning",
  critical_low: "danger",
  critical_high: "danger",

  // Stock ("low" is also a lab flag, with the same colour)
  low: "warning",
  out: "warning",
  expiring: "warning",
  expired: "warning",

  // Money
  open: "warning",
  billed: "success",
  issued: "default",
  unpaid: "warning",
  part_paid: "warning",
  paid: "success",
  refund_due: "info",
  pending: "warning",
  posted: "success",
};
