import type { Request } from "express";
import type { Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import Enrolment, { PROMOTION_ACTIONS, type IEnrolment } from "../models/enrolment.model";
import Level, { type ILevel } from "../models/level.model";
import Programme from "../models/programme.model";
import Section, { type ISection } from "../models/section.model";
import Student from "../models/student.model";
import TimetableEntry from "../models/timetableEntry.model";
import { studentPercents } from "../services/attendance.service";
import { latestCards } from "../services/exams.service";
import { balances } from "../services/fees.service";
import { getInstitution } from "../services/institution.service";
import { labelSections, studentRefs, uniq } from "../services/refs.service";
import { enrol } from "../services/student.service";
import { rowsOf } from "../utils/fields";
import { calendarDay, fail, handle, HttpError, objectId, ok, oneOf } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;
type LeanLevel = ILevel & { _id: Id };
type LeanSection = ISection & { _id: Id };

/** The next class in the same programme. Schools go on to the first class of the next stage. */
async function nextLevelOf(org: Id, level: LeanLevel, school: boolean): Promise<LeanLevel | null> {
  const next = await Level.findOne({ org, programme: level.programme, order: { $gt: level.order } }).sort({ order: 1 }).lean<LeanLevel>();
  if (next || !school || level.isFinal) return next;
  const programme = await Programme.findOne({ org, _id: level.programme }, "order").lean();
  const following = programme && (await Programme.findOne({ org, active: true, order: { $gt: programme.order } }).sort({ order: 1 }).lean());
  return following ? Level.findOne({ org, programme: following._id }).sort({ order: 1 }).lean<LeanLevel>() : null;
}

/** Where students of a section can go: later years, and for colleges the same year too. */
async function plan(req: Request, sectionId: unknown) {
  const org = req.orgId;
  const from = await Section.findOne({ _id: objectId(sectionId, "Section"), org }).lean<LeanSection>();
  if (!from) return fail(404, "Not found.");
  const [level, year, institution] = await Promise.all([Level.findOne({ _id: from.level, org }).lean<LeanLevel>(), AcademicYear.findOne({ _id: from.year, org }).lean(), getInstitution(org)]);
  if (!level || !year) return fail(404, "Not found.");
  const school = institution.type === "school";
  const nextLevel = await nextLevelOf(org, level, school);
  const years = await AcademicYear.find({ org, status: { $ne: "closed" }, startDate: school ? { $gt: year.startDate } : { $gte: year.startDate } }).sort({ startDate: 1 }).lean();
  const sections = await Section.find({ org, status: "active", year: { $in: years.map((y) => y._id) }, level: { $in: uniq([level._id, nextLevel?._id]) }, _id: { $ne: from._id } }).sort({ name: 1 }).lean<LeanSection[]>();
  return { from, level, nextLevel, years, sections };
}

// GET /promotion
export const preview = handle(async (req, res) => {
  const org = req.orgId;
  const { from, level, nextLevel, years, sections } = await plan(req, req.query.section);
  const enrolments = await Enrolment.find({ org, section: from._id, status: "active" }, "student from").sort({ rollNo: 1, _id: 1 }).lean();
  const ids = enrolments.map((e) => e.student);
  const since = (await AcademicYear.findOne({ _id: from.year, org }, "startDate").lean())!.startDate;
  const [labels, refs, cards, percents, dues] = await Promise.all([labelSections(org, [from, ...sections]), studentRefs(org, ids), latestCards(org, ids), studentPercents(org, ids, since, today()), balances(org, ids)]);
  const label = (s: LeanSection) => labels.get(String(s._id))!;
  ok(res, {
    from: label(from),
    nextLevel: nextLevel && { _id: nextLevel._id, name: nextLevel.name },
    isFinal: level.isFinal,
    repeatAllowed: level.repeatAllowed,
    targets: years.map((y) => {
      const inYear = sections.filter((s) => s.year.equals(y._id));
      return { year: { _id: y._id, name: y.name }, sections: inYear.filter((s) => nextLevel?._id.equals(s.level)).map(label), repeatSections: inYear.filter((s) => s.level.equals(level._id)).map(label) };
    }),
    rows: ids.map((id) => {
      const key = String(id);
      const card = cards.get(key);
      return { student: refs.get(key)!, lastResult: card?.result ?? null, percent: card?.percent ?? null, attendancePercent: percents.get(key) ?? null, duePaise: dues.get(key)?.balancePaise ?? 0 };
    }),
  });
});

const ENDED = { promote: "promoted", repeat: "repeated", complete: "completed" } as const;

// POST /promotion
export const promote = handle(async (req, res) => {
  const org = req.orgId;
  const on = calendarDay(req.body.on);
  const { from, level, nextLevel, years, sections } = await plan(req, req.body.fromSection);
  const startOf = new Map(years.map((y) => [String(y._id), y.startDate]));
  const rows = rowsOf(req.body.rows, "Students", 300).map((r) => {
    const student = objectId(r.student, "Student");
    const action = oneOf(r.action, PROMOTION_ACTIONS, "Action");
    if (action === "complete") return level.isFinal ? { student, action, target: null } : fail(400, "Only the final class can be completed.");
    if (action === "repeat" && !level.repeatAllowed) fail(400, "Students cannot be held back in this class.");
    if (action === "promote" && (level.isFinal || !nextLevel)) fail(400, "This is the final class, so its students complete instead of moving up.");
    const wanted = objectId(r.toSection, "New section");
    const target = sections.find((s) => s._id.equals(wanted) && s.level.equals(action === "repeat" ? level._id : nextLevel!._id));
    return target ? { student, action, target } : fail(400, "Choose a section of the right class and year for every student.");
  });
  if (!rows.length) fail(400, "Choose at least one student");
  if (new Set(rows.map((r) => String(r.student))).size !== rows.length) fail(400, "A student is in the list twice.");
  const names = new Map((await Student.find({ org, _id: { $in: rows.map((r) => r.student) } }, "name").lean()).map((s) => [String(s._id), s.name]));
  // New roll numbers follow name order.
  rows.sort((a, b) => (names.get(String(a.student)) ?? "").localeCompare(names.get(String(b.student)) ?? ""));

  const place = async (student: Id, next: { year: Id | null; section: Id | null }) => {
    const start = startOf.get(String(next.year)) ?? on;
    await enrol({ org, student, year: next.year!, section: next.section!, from: start > on ? start : on });
  };
  const complete = (student: Id) => Student.updateOne({ _id: student, org }, { status: "alumni", leftOn: on });

  const result = { moved: 0, alreadyMoved: 0, failed: [] as { student: string; name: string; message: string }[] };
  for (const { student, action, target } of rows) {
    try {
      const next: NonNullable<IEnrolment["next"]> = { action, year: target?.year ?? null, section: target?._id ?? null };
      const { modifiedCount } = await Enrolment.updateOne({ org, student, section: from._id, status: "active" }, { status: ENDED[action], to: on, next });
      if (modifiedCount) {
        if (target) await place(student, next);
        else await complete(student);
        result.moved++;
        continue;
      }
      // Nothing active here: an earlier run already ended it, and may have stopped before the new enrolment.
      const [earlier, active] = await Promise.all([Enrolment.findOne({ org, student, section: from._id, next: { $ne: null } }).lean(), Enrolment.exists({ org, student, status: "active" })]);
      if (!earlier?.next) fail(409, "This student is not in this section now.");
      if (earlier!.next!.section && !active) await place(student, earlier!.next!);
      if (earlier!.next!.action === "complete") await complete(student);
      result.alreadyMoved++;
    } catch (err) {
      if (!(err instanceof HttpError)) console.error("[promotion]", err);
      result.failed.push({ student: String(student), name: names.get(String(student)) ?? "", message: err instanceof HttpError ? err.message : "Could not be moved. Try again." });
    }
  }
  if (!(await Enrolment.exists({ org, section: from._id, status: "active" }))) {
    await Section.updateOne({ _id: from._id, org }, { status: "closed" });
    await TimetableEntry.updateMany({ org, section: from._id, active: true }, { active: false });
  }
  const label = (await labelSections(org, [from])).get(String(from._id))?.label;
  await logActivity(req, { action: "update", entity: "promotion", entityId: from._id, summary: `Moved ${result.moved} students from ${label}`, after: result });
  ok(res, result);
});
