import type { Types } from "mongoose";
import Guardian from "../models/guardian.model";
import Student from "../models/student.model";
import { notify, sendMessage } from "./notify.service";
import { uniq } from "./refs.service";

type Id = Types.ObjectId;

export interface FamilyAlert {
  student: Id;
  title: string;
  body: string;
  /** Page under /parent and /student. */
  page: "fees" | "results";
  /** Also sends a message to the primary guardian under this template name. */
  template?: string;
}

async function deliver(org: Id, alerts: FamilyAlert[]) {
  const students = await Student.find({ org, _id: { $in: uniq(alerts.map((a) => a.student)) } }, "user guardians").lean();
  const guardians = await Guardian.find({ org, _id: { $in: uniq(students.flatMap((s) => s.guardians.map((g) => g.guardian))) } }, "phone user").lean();
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const guardianById = new Map(guardians.map((g) => [String(g._id), g]));

  const one = async (alert: FamilyAlert) => {
    const student = studentById.get(String(alert.student));
    if (!student) return;
    const parents = uniq(student.guardians.map((g) => guardianById.get(String(g.guardian))?.user));
    const primary = student.guardians.find((g) => g.isPrimary) ?? student.guardians[0];
    const phone = primary && guardianById.get(String(primary.guardian))?.phone;
    const { title, body, page, template } = alert;
    await Promise.all([
      notify({ org, users: parents, title, body, href: `/parent/${page}?student=${student._id}` }),
      notify({ org, users: uniq([student.user]), title, body, href: `/student/${page}` }),
      template && phone ? sendMessage({ org, to: `+91${phone}`, channel: "whatsapp", template, body }) : null,
    ]);
  };
  for (let i = 0; i < alerts.length; i += 10) await Promise.all(alerts.slice(i, i + 10).map((a) => one(a).catch((err) => console.error("[family-alert]", err))));
}

/** Tells families in the background, so a slow message provider never holds up the desk. */
export function alertFamilies(org: Id, alerts: FamilyAlert[]) {
  if (alerts.length) void deliver(org, alerts).catch((err) => console.error("[family-alert]", err));
}
