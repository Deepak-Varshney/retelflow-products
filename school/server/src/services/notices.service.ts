import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { can } from "../middleware/auth";
import Enrolment from "../models/enrolment.model";
import Guardian from "../models/guardian.model";
import Notice, { type INotice } from "../models/notice.model";
import NoticeRead from "../models/noticeRead.model";
import Role from "../models/role.model";
import Section from "../models/section.model";
import Staff from "../models/staff.model";
import Student from "../models/student.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import User from "../models/user.model";
import { sectionRefs, uniq, userNames } from "./refs.service";
import { getScope } from "./scope.service";

type Id = Types.ObjectId;
export type LeanNotice = INotice & { _id: Id };

/** Notices meant for this login, plus its own. */
export async function audienceFilter(req: Request): Promise<FilterQuery<INotice>> {
  const scope = await getScope(req);
  const org = req.orgId;
  const own = { createdBy: req.user._id };
  if (scope.kind === "ORG") return { org, $or: [{ audience: { $in: ["everyone", "staff"] } }, own] };
  if (scope.kind === "TEACHER") return { org, $or: [{ audience: { $in: ["everyone", "staff"] } }, { audience: "sections", sections: { $in: scope.mySections } }, own] };
  const sections = await Enrolment.distinct("section", { org, student: { $in: scope.students }, status: "active" });
  return { org, $or: [{ audience: { $in: ["everyone", "families"] } }, { audience: "sections", sections: { $in: sections } }] };
}

/** What the list shows. People who manage notices see all of them. */
export async function visibleFilter(req: Request): Promise<FilterQuery<INotice>> {
  return can(req.user, "notices", "update") && (await getScope(req)).kind === "ORG" ? { org: req.orgId } : audienceFilter(req);
}

type Audience = Pick<INotice, "audience" | "sections">;

/** Active logins behind each audience, loaded once for any number of notices. */
export async function audienceUsers(org: Id, notices: Audience[]): Promise<(notice: Audience) => Set<string>> {
  const sectionIds = uniq(notices.filter((n) => n.audience === "sections").flatMap((n) => n.sections));
  const [users, familyRoles, enrolments, sections, assignments] = await Promise.all([
    User.find({ org, status: "active" }, "role").lean(),
    Role.distinct("_id", { org, key: { $in: ["student", "parent"] } }),
    Enrolment.find({ org, section: { $in: sectionIds }, status: "active" }, "section student").lean(),
    Section.find({ org, _id: { $in: sectionIds } }, "classTeacher").lean(),
    TeachingAssignment.find({ org, section: { $in: sectionIds } }, "section teacher").lean(),
  ]);
  const active = new Set(users.map((u) => String(u._id)));
  const family = new Set(familyRoles.map(String));
  const families = new Set(users.filter((u) => family.has(String(u.role))).map((u) => String(u._id)));
  const staffUsers = new Set([...active].filter((id) => !families.has(id)));

  const bySection = new Map<string, Set<string>>(sectionIds.map((s) => [String(s), new Set()]));
  if (sectionIds.length) {
    const students = await Student.find({ org, _id: { $in: enrolments.map((e) => e.student) } }, "user guardians.guardian").lean();
    const [guardians, teachers] = await Promise.all([
      Guardian.find({ org, _id: { $in: uniq(students.flatMap((s) => s.guardians.map((g) => g.guardian))) }, user: { $ne: null } }, "user").lean(),
      Staff.find({ org, _id: { $in: uniq([...sections.map((s) => s.classTeacher), ...assignments.map((a) => a.teacher)]) }, user: { $ne: null } }, "user").lean(),
    ]);
    const guardianUser = new Map(guardians.map((g) => [String(g._id), g.user]));
    const teacherUser = new Map(teachers.map((t) => [String(t._id), t.user]));
    const studentById = new Map(students.map((s) => [String(s._id), s]));
    const add = (section: Id, user: Id | null | undefined) => {
      if (user && active.has(String(user))) bySection.get(String(section))?.add(String(user));
    };
    for (const e of enrolments) {
      const student = studentById.get(String(e.student));
      add(e.section, student?.user);
      for (const g of student?.guardians ?? []) add(e.section, guardianUser.get(String(g.guardian)));
    }
    for (const s of sections) add(s._id, teacherUser.get(String(s.classTeacher)));
    for (const a of assignments) add(a.section, teacherUser.get(String(a.teacher)));
  }
  return ({ audience, sections: chosen }) =>
    audience === "everyone" ? active : audience === "staff" ? staffUsers : audience === "families" ? families : new Set(chosen.flatMap((s) => [...(bySection.get(String(s)) ?? [])]));
}

export async function noticeItems(req: Request, notices: LeanNotice[]) {
  if (!notices.length) return [];
  const org = req.orgId;
  const ids = notices.map((n) => n._id);
  const manager = can(req.user, "notices", "update");
  const counted = notices.filter((n) => manager || n.createdBy.equals(req.user._id));
  const [labels, names, mine, reads, usersOf] = await Promise.all([
    sectionRefs(org, notices.flatMap((n) => n.sections)),
    userNames(org, notices.map((n) => n.createdBy)),
    NoticeRead.find({ org, notice: { $in: ids }, user: req.user._id }).lean(),
    counted.length
      ? NoticeRead.aggregate<{ _id: Id; read: number; acknowledged: number }>([
          { $match: { org, notice: { $in: counted.map((n) => n._id) } } },
          { $group: { _id: "$notice", read: { $sum: 1 }, acknowledged: { $sum: { $cond: [{ $ne: ["$acknowledgedAt", null] }, 1, 0] } } } },
        ])
      : [],
    counted.length ? audienceUsers(org, counted) : null,
  ]);
  const myRead = new Map(mine.map((r) => [String(r.notice), r]));
  const readCount = new Map(reads.map((r) => [String(r._id), r]));
  const withReach = new Set(counted.map((n) => String(n._id)));
  return notices.map((n) => {
    const key = String(n._id);
    const read = myRead.get(key);
    const counts = readCount.get(key);
    return {
      _id: n._id,
      title: n.title,
      body: n.body,
      audience: n.audience,
      sections: n.sections.flatMap((s) => labels.get(String(s)) ?? []),
      needsAck: n.needsAck,
      pinned: n.pinned,
      createdBy: names.get(String(n.createdBy)) ?? "",
      createdAt: n.createdAt,
      read: Boolean(read),
      acknowledged: Boolean(read?.acknowledgedAt),
      ...(usersOf && withReach.has(key) && { reach: { recipients: usersOf(n).size, read: counts?.read ?? 0, acknowledged: counts?.acknowledged ?? 0 } }),
    };
  });
}

/** Newest notices for a home screen. */
export async function homeNotices(req: Request, limit = 4) {
  if (!can(req.user, "notices", "read")) return [];
  const rows = await Notice.find(await audienceFilter(req)).sort({ pinned: -1, createdAt: -1 }).limit(limit).lean<LeanNotice[]>();
  return noticeItems(req, rows);
}
