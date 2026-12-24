import type { FilterQuery, Types } from "mongoose";
import Leave from "../models/leave.model";
import Section from "../models/section.model";
import Staff, { type IStaff } from "../models/staff.model";
import StaffAttendance from "../models/staffAttendance.model";
import { fail } from "../utils/http";
import { addDays, today } from "../utils/time";
import { activeAssignments } from "./academics.service";
import { activeYear } from "./institution.service";
import { sectionRefs } from "./refs.service";

type Id = Types.ObjectId;
type LeanStaff = IStaff & { _id: Id };

const leavesOn = async (org: Id, date: string, staff: Id[]) =>
  new Set((await Leave.find({ org, kind: "staff", status: "approved", staff: { $in: staff }, from: { $lte: date }, to: { $gte: date } }, "staff").lean()).map((l) => String(l.staff)));

export async function staffRows(org: Id, docs: LeanStaff[]) {
  const date = today();
  const [day, leaves] = await Promise.all([StaffAttendance.findOne({ org, date }, "rows").lean(), leavesOn(org, date, docs.map((d) => d._id))]);
  const marked = new Map(day?.rows.map((r) => [String(r.staff), r.status]));
  return docs.map((d) => ({
    _id: d._id,
    name: d.name,
    staffNo: d.staffNo,
    kind: d.kind,
    designation: d.designation,
    department: d.department,
    phone: d.phone,
    email: d.email,
    status: d.status,
    hasLogin: Boolean(d.user),
    today: marked.get(String(d._id)) ?? (leaves.has(String(d._id)) ? ("leave" as const) : null),
  }));
}

export async function staffDetail(org: Id, id: Id) {
  const staff = (await Staff.findOne({ _id: id, org }).lean<LeanStaff>()) ?? fail(404, "Not found.");
  const [[row], year, sections, assignments] = await Promise.all([
    staffRows(org, [staff]),
    activeYear(org),
    Section.find({ org, classTeacher: id, status: "active" }, "_id").lean(),
    activeAssignments(org, { teacher: id }),
  ]);
  const from = year?.startDate ?? addDays(today(), -365);
  const to = year?.endDate ?? addDays(today(), 365);
  const [used, labels] = await Promise.all([
    Leave.aggregate<{ _id: string; days: number }>([{ $match: { org, kind: "staff", staff: id, status: "approved", from: { $gte: from, $lte: to } } }, { $group: { _id: "$type", days: { $sum: "$days" } } }]),
    sectionRefs(org, sections.map((s) => s._id)),
  ]);
  const usedOf = (type: string) => used.find((u) => u._id === type)?.days ?? 0;
  return {
    ...row,
    joinedOn: staff.joinedOn,
    leftOn: staff.leftOn,
    address: staff.address,
    qualification: staff.qualification,
    balances: [
      ...(["casual", "sick", "earned"] as const).map((type) => ({ type, allowed: staff.leaveAllowed[type], used: usedOf(type) })),
      { type: "unpaid" as const, allowed: 0, used: usedOf("unpaid") },
    ],
    classTeacherOf: [...labels.values()],
    assignments,
  };
}

/** Everyone employed on that day, with what the register says about them. */
export async function staffDay(org: Id, date: string) {
  const employed: FilterQuery<IStaff> = { org, joinedOn: { $lte: date }, $or: [{ leftOn: null }, { leftOn: { $gte: date } }] };
  const [staff, day] = await Promise.all([Staff.find(employed, "name staffNo designation").sort({ name: 1 }).lean(), StaffAttendance.findOne({ org, date }).lean()]);
  const leaves = await leavesOn(org, date, staff.map((s) => s._id));
  const rows = new Map(day?.rows.map((r) => [String(r.staff), r]));
  return {
    date,
    version: day?.version ?? null,
    rows: staff.map((s) => {
      const row = rows.get(String(s._id));
      return {
        staff: { _id: s._id, name: s.name, staffNo: s.staffNo },
        designation: s.designation,
        status: row?.status ?? null,
        inTime: row?.inTime ?? "",
        note: row?.note ?? "",
        onLeave: leaves.has(String(s._id)),
      };
    }),
  };
}
