import type { Types } from "mongoose";
import AcademicYear, { type IAcademicYear } from "../models/academicYear.model";
import CalendarEvent from "../models/calendarEvent.model";
import Institution, { type IInstitution } from "../models/institution.model";
import Org from "../models/org.model";
import { fail } from "../utils/http";
import { addDays, weekday } from "../utils/time";

type Id = Types.ObjectId;
export type LeanInstitution = IInstitution & { _id: Id };
export type LeanYear = IAcademicYear & { _id: Id };

export const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** 1 = Monday to 7 = Sunday, the numbering used by working days and the timetable. */
export const schoolWeekday = (date: string) => weekday(date) || 7;

export const isDuplicate = (err: unknown): err is { code: 11000; keyPattern?: Record<string, number> } => (err as { code?: number })?.code === 11000;

/** The institution record of an organisation, created with defaults the first time it is read. */
export async function getInstitution(org: Id): Promise<LeanInstitution> {
  const found = await Institution.findOne({ org }).lean<LeanInstitution>();
  if (found) return found;
  const owner = await Org.findById(org, "name slug phone email address").lean();
  if (!owner) return fail(404, "Not found.");
  const slugTaken = await Institution.exists({ enquirySlug: owner.slug });
  try {
    await Institution.create({ org, name: owner.name, phone: owner.phone ?? "", email: owner.email ?? "", address: owner.address ?? "", enquirySlug: slugTaken ? "" : owner.slug });
  } catch (err) {
    if (!isDuplicate(err)) throw err; // Two first reads at once: the other one created it.
  }
  return (await Institution.findOne({ org }).lean<LeanInstitution>()) ?? fail(409, "Please try again.");
}

export const activeYear = (org: Id) => AcademicYear.findOne({ org, status: "active" }).lean<LeanYear>();

/** The start of the active year, or a year ago when none is active. */
export async function yearStart(org: Id, date: string) {
  const year = await activeYear(org);
  return year && year.startDate <= date ? year.startDate : addDays(date, -365);
}

/** Every day in the range without classes, with the reason. */
export async function closedDays(org: Id, from: string, to: string): Promise<Map<string, string>> {
  const [institution, holidays] = await Promise.all([
    getInstitution(org),
    CalendarEvent.find({ org, kind: "holiday", from: { $lte: to }, to: { $gte: from } }, "title from to").lean(),
  ]);
  const closed = new Map<string, string>();
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const holiday = holidays.find((h) => h.from <= day && h.to >= day);
    if (holiday) closed.set(day, holiday.title);
    else if (!institution.workingDays.includes(schoolWeekday(day))) closed.set(day, "Weekly off");
  }
  return closed;
}

export const closedReason = async (org: Id, date: string): Promise<string | null> => (await closedDays(org, date, date)).get(date) ?? null;
