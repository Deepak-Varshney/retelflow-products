import type { FilterQuery, Types } from "mongoose";
import Staff from "../models/staff.model";
import Substitution from "../models/substitution.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import TimetableEntry, { type ITimetableEntry } from "../models/timetableEntry.model";
import { runningSection, subjectForLevel } from "../services/academics.service";
import { DAY_NAMES, getInstitution, isDuplicate, schoolWeekday } from "../services/institution.service";
import { notify } from "../services/notify.service";
import { sectionRefs, staffRefs } from "../services/refs.service";
import { assertSectionInScope, assertStudentInScope, familyStudent, getScope } from "../services/scope.service";
import { awayStaff, coverFor, coverNeeds, dayLessons, dropCovers, entryItems, studentEntries, type LeanEntry } from "../services/timetable.service";
import { whole } from "../utils/fields";
import { calendarDay, fail, handle, objectId, ok, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";
import type { Request } from "express";

type Id = Types.ObjectId;

/** Whose timetable is asked for. Teachers fall back to their own, families to their child. */
async function subjectOfRequest(req: Request): Promise<{ teacher: Id } | { section: Id } | { student: Id }> {
  const { teacher, section, student } = req.query;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") {
    if (section) await assertSectionInScope(req, section);
    if (teacher) fail(404, "Not found.");
    // Always through the student, so electives they did not choose stay out.
    return { student: await familyStudent(req, student) };
  }
  if (student) return { student: await assertStudentInScope(req, student) };
  if (section) return { section: await assertSectionInScope(req, section) };
  if (scope.kind === "TEACHER") {
    if (teacher && String(teacher) !== String(scope.staff._id)) fail(404, "Not found.");
    return { teacher: scope.staff._id };
  }
  if (!teacher) return fail(400, "Choose a section or a teacher");
  return { teacher: objectId(teacher, "Teacher") };
}

export const getTimetable = handle(async (req, res) => {
  const org = req.orgId;
  const [who, institution] = await Promise.all([subjectOfRequest(req), getInstitution(org)]);
  const entries = "student" in who ? await studentEntries(org, who.student) : await TimetableEntry.find({ org, active: true, ...who }).lean<LeanEntry[]>();
  const items = await entryItems(org, entries);
  ok(res, { periods: institution.periods, workingDays: institution.workingDays, entries: items.sort((a, b) => a.weekday - b.weekday || a.period - b.period) });
});

export const getDay = handle(async (req, res) => {
  const date = req.query.date ? calendarDay(req.query.date) : today();
  ok(res, await dayLessons({ org: req.orgId, date, ...(await subjectOfRequest(req)) }));
});

/** Explains which existing lesson is in the way. */
async function clash(org: Id, err: unknown, entry: { teacher: Id; room: string; weekday: number; period: number }): Promise<never> {
  if (!isDuplicate(err)) throw err;
  const { weekday, period } = entry;
  const byRoom = Boolean(err.keyPattern?.room);
  const filter: FilterQuery<ITimetableEntry> = { org, active: true, weekday, period, ...(byRoom ? { room: entry.room } : { teacher: entry.teacher }) };
  const other = await TimetableEntry.findOne(filter, "section teacher").lean();
  if (!other) return fail(409, "The timetable just changed. Please try again.");
  const [sections, teachers] = await Promise.all([sectionRefs(org, [other.section]), staffRefs(org, [other.teacher])]);
  const label = sections.get(String(other.section))?.label;
  const day = DAY_NAMES[weekday];
  return fail(409, byRoom ? `${entry.room} is already used by ${label} in this period on ${day}.` : `${teachers.get(String(other.teacher))?.name} already teaches ${label} in this period on ${day}.`);
}

export const saveEntry = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const institution = await getInstitution(org);
  const weekday = whole(body.weekday, "Day", { min: 1, max: 7 });
  const period = whole(body.period, "Period", { min: 1, max: 30 });
  if (!institution.workingDays.includes(weekday)) fail(400, `${DAY_NAMES[weekday]} is a weekly off.`);
  const bell = institution.periods.find((p) => p.no === period);
  if (!bell) return fail(400, "This period does not exist.");
  if (bell.isBreak) fail(400, "Lessons cannot be placed in a break.");
  const section = await runningSection(org, body.section);
  const [subject, teacher, labels] = await Promise.all([
    subjectForLevel(org, body.subject, section.level),
    Staff.findOne({ _id: objectId(body.teacher, "Teacher"), org }, "name status").lean(),
    sectionRefs(org, [section._id]),
  ]);
  if (!teacher) return fail(404, "Not found.");
  if (teacher.status !== "active") fail(400, `${teacher.name} no longer works here.`);
  if (!subject.active) fail(400, `${subject.name} is no longer taught.`);
  const label = labels.get(String(section._id))?.label ?? "";
  const room = text(body.room, 40);

  const pair = { org, section: section._id, subject: subject._id };
  const assertAssigned = async () => {
    const assigned = await TeachingAssignment.findOne(pair, "teacher").lean();
    if (assigned && !assigned.teacher.equals(teacher._id))
      fail(409, `${subject.name} in ${label} is assigned to ${(await staffRefs(org, [assigned.teacher])).get(String(assigned.teacher))?.name}.`);
    return Boolean(assigned);
  };
  const assigned = await assertAssigned();

  const cell = { org, section: section._id, weekday, period, active: true };
  const save = () => TimetableEntry.findOneAndUpdate(cell, { $set: { subject: subject._id, teacher: teacher._id, room } }, { upsert: true }).lean<LeanEntry>();
  const before = await save()
    // Two people filling the same empty cell at once: the second one becomes an update.
    .catch((err) => (isDuplicate(err) && err.keyPattern?.section ? save() : Promise.reject(err)))
    .catch((err) => clash(org, err, { teacher: teacher._id, room, weekday, period }));
  if (!assigned)
    await TeachingAssignment.create({ ...pair, teacher: teacher._id }).catch(async (err) => {
      if (!isDuplicate(err)) throw err;
      await assertAssigned();
    });
  if (before && !before.teacher.equals(teacher._id)) await dropCovers(org, section._id, weekday, period);

  const entry = await TimetableEntry.findOne(cell).lean<LeanEntry>();
  const [item] = entry ? await entryItems(org, [entry]) : [];
  if (!item) return fail(409, "The timetable just changed. Please try again.");
  await logActivity(req, { action: "update", entity: "timetable", entityId: item._id, summary: `Set ${subject.name} with ${teacher.name} for ${label}, ${DAY_NAMES[weekday]} ${bell.name}` });
  ok(res, item);
});

export const deleteEntry = handle(async (req, res) => {
  const org = req.orgId;
  const entry = await TimetableEntry.findOneAndDelete({ _id: objectId(req.params.id), org, active: true }).lean<LeanEntry>();
  if (!entry) return fail(404, "Not found.");
  await dropCovers(org, entry.section, entry.weekday, entry.period);
  const label = (await sectionRefs(org, [entry.section])).get(String(entry.section))?.label;
  await logActivity(req, { action: "delete", entity: "timetable", entityId: entry._id, summary: `Removed a lesson of ${label}, ${DAY_NAMES[entry.weekday]} period ${entry.period}` });
  ok(res, { ok: true });
});

// ── Substitutions ───────────────────────────────────────────

export const listCovers = handle(async (req, res) => ok(res, await coverNeeds(req.orgId, req.query.date ? calendarDay(req.query.date) : today())));

export const saveCover = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const date = calendarDay(body.date);
  const section = objectId(body.section, "Section");
  const period = whole(body.period, "Period", { min: 1, max: 30 });
  const weekday = schoolWeekday(date);
  const find = async () => (await coverNeeds(org, date)).find((n) => n.period === period && String(n.section._id) === String(section)) ?? fail(400, "This lesson does not need cover.");
  const need = await find();
  const key = { org, date, section, period };

  if (!body.substitute) {
    const removed = await Substitution.findOneAndDelete(key).lean();
    if (removed) {
      const user = (await Staff.findOne({ _id: removed.substitute, org }, "user").lean())?.user;
      if (user) await notify({ org, users: [user], title: "Cover cancelled", body: `You no longer cover ${need.section.label}, period ${period} on ${date}`, href: "/teacher" });
      await logActivity(req, { action: "delete", entity: "substitution", entityId: removed._id, summary: `Removed the cover for ${need.section.label}, period ${period} on ${date}` });
    }
    return ok(res, await find());
  }

  const substitute = await Staff.findOne({ _id: objectId(body.substitute, "Teacher"), org, status: "active" }, "name user").lean();
  if (!substitute) return fail(404, "Not found.");
  const [away, lesson, covers] = await Promise.all([
    awayStaff(org, date),
    TimetableEntry.exists({ org, active: true, weekday, period, teacher: substitute._id }),
    Substitution.find({ org, date, period, $or: [{ section }, { substitute: substitute._id }] }).lean(),
  ]);
  if (away.has(String(substitute._id))) fail(409, `${substitute.name} is away on this day.`);
  const busy = `${substitute.name} already has a class in this period.`;
  if (lesson) fail(409, busy);
  // A cover left behind by a lesson that has since changed must not block this teacher.
  const stale = covers.filter((c) => !c.section.equals(section));
  if (stale.length) {
    const entries = await TimetableEntry.find({ org, active: true, weekday, period, section: { $in: stale.map((c) => c.section) } }).lean<LeanEntry[]>();
    const dead = stale.filter((c) => !entries.some((e) => coverFor(e, [c])));
    if (dead.length < stale.length) fail(409, busy);
    await Substitution.deleteMany({ org, _id: { $in: dead.map((c) => c._id) } });
  }
  const set = { subject: need.subject._id, absentTeacher: need.absentTeacher._id, substitute: substitute._id };
  const save = () => Substitution.findOneAndUpdate(key, { $set: set }, { upsert: true }).lean();
  const before = await save()
    .catch((err) => (isDuplicate(err) && err.keyPattern?.section ? save() : Promise.reject(err)))
    .catch((err) => (isDuplicate(err) ? fail(409, busy) : Promise.reject(err)));
  if (!before || !before.substitute.equals(substitute._id)) {
    if (substitute.user)
      await notify({ org, users: [substitute.user], title: `Cover ${need.section.label}, period ${period}`, body: `${need.subject.name} on ${date}, ${need.start} to ${need.end}, for ${need.absentTeacher.name}`, href: "/teacher" });
    await logActivity(req, { action: "update", entity: "substitution", entityId: section, summary: `${substitute.name} covers ${need.section.label}, period ${period} on ${date} for ${need.absentTeacher.name}` });
  }
  ok(res, await find());
});
