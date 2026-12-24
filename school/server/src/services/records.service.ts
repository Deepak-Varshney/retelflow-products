import type { Types } from "mongoose";
import Guardian from "../models/guardian.model";
import Student from "../models/student.model";
import { getInstitution } from "./institution.service";
import { uniq } from "./refs.service";

/** Active students with what their record still needs. */
export async function recordGaps(org: Types.ObjectId) {
  const [institution, students] = await Promise.all([
    getInstitution(org),
    Student.find({ org, status: "active" }, "name bloodGroup address penNumber apaarConsent dataConsent guardians documents").sort({ name: 1, _id: 1 }).lean(),
  ]);
  const withPhone = new Set((await Guardian.distinct("_id", { org, _id: { $in: uniq(students.flatMap((s) => s.guardians.map((g) => g.guardian))) }, phone: { $gt: "" } })).map(String));
  return students.map((s) => ({
    student: s._id,
    apaarConsent: s.apaarConsent,
    dataConsent: s.dataConsent,
    missing: [
      !s.guardians.some((g) => withPhone.has(String(g.guardian))) && "Guardian phone",
      !s.address && "Address",
      !s.bloodGroup && "Blood group",
      institution.type === "school" && !s.penNumber && "PEN",
      s.dataConsent === "not_asked" && "Data consent",
      // A refusal is a complete answer; only an unasked question is a gap.
      institution.type === "school" && s.apaarConsent === "not_asked" && "APAAR consent",
      ...s.documents.filter((d) => !d.received).map((d) => d.name),
    ].filter((m): m is string => Boolean(m)),
  }));
}
