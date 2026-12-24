import type { FilterQuery, Types } from "mongoose";
import { can } from "../middleware/auth";
import AcademicYear from "../models/academicYear.model";
import Certificate, { CERTIFICATE_KINDS, type CertificateKind, type ICertificate } from "../models/certificate.model";
import Enrolment from "../models/enrolment.model";
import Student from "../models/student.model";
import User from "../models/user.model";
import { balances, rupees } from "../services/fees.service";
import { isDuplicate } from "../services/institution.service";
import { documentNumber } from "../services/numbers.service";
import { primaryContacts } from "../services/people.service";
import { findStudentIds, sectionRefs, studentRefs, userNames } from "../services/refs.service";
import { endUserSessions } from "../services/session.service";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;
type LeanCertificate = ICertificate & { _id: Id };

const PREFIX: Record<CertificateKind, string> = { bonafide: "BON", character: "CHR", transfer: "TC" };

async function certificateItems(org: Id, rows: LeanCertificate[]) {
  const [students, users] = await Promise.all([studentRefs(org, rows.map((r) => r.student)), userNames(org, rows.map((r) => r.issuedBy))]);
  return rows.map((r) => ({
    _id: r._id,
    number: r.number,
    kind: r.kind,
    student: students.get(String(r.student))!,
    issuedOn: r.issuedOn,
    purpose: r.purpose,
    issuedBy: users.get(String(r.issuedBy)) ?? "",
    snapshot: r.snapshot,
  }));
}

export const listCertificates = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const filter: FilterQuery<ICertificate> = { org };
  if (req.query.kind) filter.kind = oneOf(req.query.kind, CERTIFICATE_KINDS, "Certificate type");
  if (text(req.query.q)) filter.$or = [{ number: rx(req.query.q) }, { student: { $in: await findStudentIds(org, req.query.q) } }];
  const [rows, total] = await Promise.all([Certificate.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean<LeanCertificate[]>(), Certificate.countDocuments(filter)]);
  list(res, await certificateItems(org, rows), total, req);
});

export const getCertificate = handle(async (req, res) => {
  const row = await Certificate.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean<LeanCertificate>();
  if (!row) return fail(404, "Not found.");
  ok(res, (await certificateItems(req.orgId, [row]))[0]);
});

/** What a transfer certificate does to the student. Every step can be repeated. */
async function markLeft(org: Id, student: Id, leftOn: string) {
  const row = await Student.findOneAndUpdate({ _id: student, org }, { status: "left", leftOn }).lean();
  await Enrolment.updateMany({ org, student, status: "active" }, { status: "left", to: leftOn });
  if (row?.user) {
    await User.updateOne({ _id: row.user, org }, { status: "inactive" });
    await endUserSessions(row.user);
  }
}

// POST /certificates
export const createCertificate = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const kind = oneOf(body.kind, CERTIFICATE_KINDS, "Certificate type");
  const student = await Student.findOne({ _id: objectId(body.student, "Student"), org }).lean();
  if (!student) return fail(404, "Not found.");
  const transfer = kind === "transfer";
  const first = () => Certificate.findOne({ org, student: student._id, kind: "transfer" }).lean<LeanCertificate>();
  const finish = async (row: LeanCertificate) => {
    // Picks up again if the first request stopped before the student was marked as left.
    if (student.status === "active") await markLeft(org, student._id, row.snapshot.leftOn ?? row.issuedOn);
    ok(res, (await certificateItems(org, [row]))[0]);
  };
  if (transfer) {
    const existing = await first();
    if (existing) return finish(existing);
  }

  const leftOn = transfer ? (body.leftOn ? calendarDay(body.leftOn, "Last day") : today()) : student.leftOn;
  if (transfer && leftOn! > today()) fail(400, "The last day cannot be in the future.");
  if (transfer && leftOn! < student.admittedOn) fail(400, "The last day cannot be before the admission date.");
  const override = text(body.overrideDues, 200);
  let duePaise = 0;
  if (transfer) {
    duePaise = (await balances(org, [student._id])).get(String(student._id))?.balancePaise ?? 0;
    if (duePaise > 0 && !override) fail(409, `${rupees(duePaise)} is due. Clear it or record a reason to override.`);
    if (duePaise > 0 && !can(req.user, "certificates", "delete")) fail(403, "Only an administrator can issue this while fees are due.");
  }

  const [enrolment, contacts] = await Promise.all([
    Enrolment.findOne({ org, student: student._id }).sort({ from: -1, _id: -1 }).lean(),
    primaryContacts(org, [student._id]),
  ]);
  const [labels, year] = await Promise.all([sectionRefs(org, [enrolment?.section]), enrolment ? AcademicYear.findOne({ _id: enrolment.year, org }, "name").lean() : null]);
  let row: LeanCertificate;
  try {
    row = (
      await Certificate.create({
        org,
        number: await documentNumber(org, `cert-${kind}`, PREFIX[kind], 4),
        kind,
        student: student._id,
        issuedOn: today(),
        purpose: text(body.purpose, 200),
        issuedBy: req.user._id,
        snapshot: {
          studentName: student.name,
          guardianName: contacts.get(String(student._id))?.name ?? "",
          dob: student.dob,
          admissionNo: student.admissionNo,
          sectionLabel: labels.get(String(enrolment?.section))?.label ?? "",
          yearName: year?.name ?? "",
          admittedOn: student.admittedOn,
          leftOn,
          conduct: text(body.conduct, 100),
          reasonForLeaving: transfer ? text(body.reasonForLeaving, 200) : "",
        },
      })
    ).toObject() as LeanCertificate;
  } catch (err) {
    const existing = transfer && isDuplicate(err) ? await first() : null;
    if (existing) return finish(existing);
    throw err;
  }
  if (transfer) await markLeft(org, student._id, leftOn!);
  await logActivity(req, {
    action: "create",
    entity: "certificate",
    entityId: row._id,
    summary: `Issued ${kind} certificate ${row.number} to ${student.name}${duePaise > 0 ? ` with ${rupees(duePaise)} due: ${override}` : ""}`,
    ...(transfer && { before: { status: student.status }, after: { status: "left", leftOn } }),
  });
  ok(res, (await certificateItems(org, [row]))[0], 201);
});
