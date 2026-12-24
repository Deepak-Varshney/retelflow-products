import type { Types } from "mongoose";
import Leave, { type ILeave } from "../models/leave.model";
import TimetableEntry from "../models/timetableEntry.model";
import { fail } from "../utils/http";
import { addDays } from "../utils/time";
import { closedDays, schoolWeekday } from "./institution.service";
import { staffRefs, studentRefs, userNames } from "./refs.service";

type Id = Types.ObjectId;
export type LeanLeave = ILeave & { _id: Id };

const common = (l: LeanLeave, people: Map<string, string>) => ({
  from: l.from,
  to: l.to,
  reason: l.reason,
  status: l.status,
  decidedBy: people.get(String(l.decidedBy)) ?? null,
  decisionNote: l.decisionNote,
  createdAt: l.createdAt,
});

export async function studentLeaveItems(org: Id, rows: LeanLeave[]) {
  const [students, people] = await Promise.all([studentRefs(org, rows.map((r) => r.student)), userNames(org, rows.flatMap((r) => [r.requestedBy, r.decidedBy]))]);
  return rows.flatMap((r) => {
    const student = students.get(String(r.student));
    return student ? [{ _id: r._id, student, ...common(r, people), requestedBy: people.get(String(r.requestedBy)) ?? "" }] : [];
  });
}

export async function staffLeaveItems(org: Id, rows: LeanLeave[]) {
  if (!rows.length) return [];
  const [staff, people, entries, closed] = await Promise.all([
    staffRefs(org, rows.map((r) => r.staff)),
    userNames(org, rows.map((r) => r.decidedBy)),
    TimetableEntry.find({ org, active: true, teacher: { $in: rows.map((r) => r.staff) } }, "teacher weekday").lean(),
    closedDays(org, rows.reduce((a, r) => (r.from < a ? r.from : a), rows[0].from), rows.reduce((a, r) => (r.to > a ? r.to : a), rows[0].to)),
  ]);
  const lessons = new Map<string, number>();
  for (const e of entries) lessons.set(`${e.teacher}|${e.weekday}`, (lessons.get(`${e.teacher}|${e.weekday}`) ?? 0) + 1);
  return rows.flatMap((r) => {
    const who = staff.get(String(r.staff));
    if (!who) return [];
    let lessonsToCover = 0;
    for (let day = r.from; day <= r.to; day = addDays(day, 1)) if (!closed.has(day)) lessonsToCover += lessons.get(`${r.staff}|${schoolWeekday(day)}`) ?? 0;
    return [{ _id: r._id, staff: who, type: r.type ?? "casual", days: r.days, lessonsToCover, ...common(r, people) }];
  });
}

/** Saves a request unless one already covers these days, even when two arrive at the same moment. */
export async function addLeave(fields: Omit<Partial<ILeave>, "org"> & { org: Id; from: string; to: string }): Promise<LeanLeave> {
  const clash = "There is already a leave request for these days.";
  const { org, from, to, staff, student } = fields;
  const same = { org, ...(staff ? { staff } : { student }), status: { $in: ["pending", "approved"] }, from: { $lte: to }, to: { $gte: from } };
  if (await Leave.exists(same)) fail(409, clash);
  const leave = await Leave.create(fields);
  if (await Leave.exists({ ...same, _id: { $lt: leave._id } })) {
    await Leave.deleteOne({ _id: leave._id, org });
    fail(409, clash);
  }
  return leave.toObject();
}
