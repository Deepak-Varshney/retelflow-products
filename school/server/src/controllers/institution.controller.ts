import Institution, { ATTENDANCE_MODES, INSTITUTION_TYPES, LATE_FEE_KINDS, type IPeriod } from "../models/institution.model";
import Student from "../models/student.model";
import TimetableEntry from "../models/timetableEntry.model";
import { getInstitution, isDuplicate } from "../services/institution.service";
import { emailAddress } from "../services/people.service";
import { clock, record, required, rowsOf, whole } from "../utils/fields";
import { fail, handle, ok, oneOf, paise, text } from "../utils/http";
import { logActivity } from "../utils/log";

const present = ({ org: _org, createdAt: _c, updatedAt: _u, __v: _v, ...institution }: Record<string, unknown>) => institution;

export const readInstitution = handle(async (req, res) => ok(res, present({ ...(await getInstitution(req.orgId)) })));

const LINES = { board: 80, affiliationNo: 60, udiseCode: 40, address: 300, phone: 30, principalName: 100, upiPayeeName: 100, receiptFooter: 300 } as const;

function readPeriods(value: unknown): IPeriod[] {
  const periods = rowsOf(value, "Bell times", 20).map((row) => ({
    no: whole(row.no, "Period number", { min: 1, max: 30 }),
    name: required(row.name, "Period name", 40),
    start: clock(row.start, "Period start"),
    end: clock(row.end, "Period end"),
    isBreak: row.isBreak === true,
  }));
  if (!periods.length) fail(400, "Add at least one period");
  periods.sort((a, b) => a.start.localeCompare(b.start));
  periods.forEach((p, i) => {
    if (p.end <= p.start) fail(400, `${p.name} must end after it starts`);
    if (i && p.start < periods[i - 1].end) fail(400, `${p.name} overlaps ${periods[i - 1].name}`);
  });
  if (new Set(periods.map((p) => p.no)).size !== periods.length) fail(400, "Each period needs its own number");
  return periods;
}

export const updateInstitution = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const before = await getInstitution(org);
  const set: Record<string, unknown> = {};

  if ("name" in body) set.name = required(body.name, "Name", 160);
  for (const [key, max] of Object.entries(LINES)) if (key in body) set[key] = text(body[key], max);
  if ("email" in body) set.email = emailAddress(body.email);
  if ("type" in body) {
    set.type = oneOf(body.type, INSTITUTION_TYPES, "Institution type");
    if (set.type !== before.type) {
      if (await Student.exists({ org })) fail(409, "Institution type cannot change after students are added.");
      set.attendanceMode = set.type === "college" ? "period" : "daily";
    }
  }
  if ("attendanceMode" in body) set.attendanceMode = oneOf(body.attendanceMode, ATTENDANCE_MODES, "Attendance mode");
  if ("attendanceLockTime" in body) set.attendanceLockTime = clock(body.attendanceLockTime, "Attendance lock time");
  if ("minAttendancePercent" in body) set.minAttendancePercent = whole(body.minAttendancePercent, "Minimum attendance", { max: 100 });
  if ("workingDays" in body) {
    const days = Array.isArray(body.workingDays) ? [...new Set((body.workingDays as unknown[]).map((d) => whole(d, "Working day", { min: 1, max: 7 })))].sort() : [];
    if (!days.length) fail(400, "Choose at least one working day");
    set.workingDays = days;
  }
  if ("periods" in body) {
    const periods = readPeriods(body.periods);
    const lessons = periods.filter((p) => !p.isBreak).map((p) => p.no);
    const stranded = await TimetableEntry.findOne({ org, active: true, period: { $nin: lessons } }, "period").lean();
    if (stranded) fail(409, `Move the lessons in ${before.periods.find((p) => p.no === stranded.period)?.name ?? `period ${stranded.period}`} first.`);
    set.periods = periods;
  }
  if ("lateFee" in body) {
    const rule = record(body.lateFee);
    set.lateFee = {
      kind: oneOf(rule.kind, LATE_FEE_KINDS, "Late fee type"),
      amountPaise: paise(rule.amountPaise ?? 0, "Late fee"),
      graceDays: whole(rule.graceDays, "Grace days", { max: 365, fallback: 0 }),
      capPaise: paise(rule.capPaise ?? 0, "Late fee cap"),
    };
  }
  if ("upiId" in body) {
    set.upiId = text(body.upiId, 100);
    if (set.upiId && !/^[\w.-]{2,}@[a-z][a-z0-9.-]*$/i.test(set.upiId as string)) fail(400, "Enter a valid UPI ID, for example school@bank");
  }
  if ("libraryLoanDays" in body) set.libraryLoanDays = whole(body.libraryLoanDays, "Library loan days", { min: 1, max: 365 });
  if ("libraryFinePerDayPaise" in body) set.libraryFinePerDayPaise = paise(body.libraryFinePerDayPaise, "Library fine");
  if ("enquirySlug" in body) {
    set.enquirySlug = text(body.enquirySlug, 60).toLowerCase();
    if (set.enquirySlug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(set.enquirySlug as string)) fail(400, "Use small letters, numbers and hyphens in the enquiry link");
  }
  if ("enquiryOpen" in body) set.enquiryOpen = body.enquiryOpen === true;
  if ("enquirySlug" in set || "enquiryOpen" in set) {
    if ((set.enquiryOpen ?? before.enquiryOpen) && !(set.enquirySlug ?? before.enquirySlug)) fail(400, "Add an enquiry link name before opening the form");
  }
  if ("skills" in body) {
    if (!Array.isArray(body.skills)) fail(400, "Skills are not valid");
    set.skills = [...new Set((body.skills as unknown[]).slice(0, 12).map((s) => text(s, 60)).filter(Boolean))];
  }

  const after = await Institution.findOneAndUpdate({ org }, { $set: set }, { new: true, runValidators: true })
    .lean()
    .catch((err) => (isDuplicate(err) ? fail(409, "This enquiry link is already in use.") : Promise.reject(err)));
  const changed = Object.keys(set);
  await logActivity(req, {
    action: "update",
    entity: "institution",
    entityId: before._id,
    summary: "Changed the institution settings",
    before: Object.fromEntries(changed.map((k) => [k, before[k as keyof typeof before]])),
    after: set,
  });
  ok(res, present({ ...after }));
});
