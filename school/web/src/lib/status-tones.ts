import type { Tone } from "@/components/kit/layout";

/** The colour each status value uses everywhere. Unlisted values are neutral. */
export const STATUS_TONES: Record<string, Tone> = {
  active: "success",
  inactive: "default",
  sent: "success",
  recorded: "default",
  failed: "danger",

  // Years, sections, students
  planned: "info",
  closed: "default",
  alumni: "info",
  left: "default",
  promoted: "success",
  repeated: "warning",
  completed: "success",

  // Attendance
  present: "success",
  absent: "danger",
  late: "warning",
  leave: "info",
  half_day: "warning",

  // Requests and claims
  pending: "warning",
  approved: "success",
  rejected: "danger",
  cancelled: "default",
  submitted: "info",
  confirming: "info",
  confirmed: "success",

  // Homework
  done: "info",
  checked: "success",
  incomplete: "warning",

  // Exams
  draft: "default",
  marks_open: "info",
  open: "warning",
  published: "success",
  pass: "success",
  needs_improvement: "warning",
  beginner: "warning",
  progressing: "info",
  proficient: "success",

  // Fees
  due: "info",
  partial: "warning",
  paid: "success",
  overdue: "danger",
  processing: "info",
  posted: "success",

  // Enquiries
  new: "brand",
  contacted: "info",
  visit: "info",
  applied: "warning",
  offered: "brand",
  enrolled: "success",
  lost: "default",

  // Consent
  not_asked: "warning",
  given: "success",
  refused: "default",

  // Library and calendar
  issued: "info",
  returned: "success",
  holiday: "danger",
  event: "brand",
  ptm: "warning",
  exam: "info",
};
