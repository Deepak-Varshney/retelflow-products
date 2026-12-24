import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { ALLERGY_SEVERITIES, ALLERGY_STATUSES, BLOOD_GROUPS, SEXES } from "../config/lists";
import { OWNER_KEY } from "../config/actions";
import { can } from "../middleware/auth";
import AccessGrant from "../models/accessGrant.model";
import Admission from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Bill from "../models/bill.model";
import Charge from "../models/charge.model";
import type { Lean } from "../models/clinicalParts";
import Consultation from "../models/consultation.model";
import { nextNumber } from "../models/counter.model";
import DischargeSummary from "../models/dischargeSummary.model";
import LabOrder from "../models/labOrder.model";
import Patient, { type IPatient } from "../models/patient.model";
import Role from "../models/role.model";
import User from "../models/user.model";
import Vitals from "../models/vitals.model";
import { admissionRows } from "../services/admission.service";
import { billRows } from "../services/bill.service";
import { chargeView } from "../services/charge.service";
import { consultationViews, summaryView, vitalsView } from "../services/clinical.service";
import { labOrderViews } from "../services/lab.service";
import { notify } from "../services/notify.service";
import { findDuplicates, nameKeyOf, patientBand, patientSearch, patientView } from "../services/patient.service";
import { appointmentRows } from "../services/queue.service";
import { assertPatientAccess, isLimited, patientFilter, scopeIds } from "../services/scope.service";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, phoneNumber, text } from "../utils/http";
import { asList, asObject, isDuplicate, requestKeyOf, required, textList, whole, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { addDays, today } from "../utils/time";

/** Age is either a date of birth or completed years with the day they were told. */
function readAge(body: Body): Pick<IPatient, "dob" | "ageYears" | "ageOn"> {
  if (text(body.dob)) {
    const dob = calendarDay(body.dob, "Date of birth");
    if (dob > today() || dob < addDays(today(), -130 * 366)) fail(400, "Date of birth is not valid");
    return { dob };
  }
  if (text(body.ageYears) === "") return {};
  if (Number(body.ageYears) === 0) fail(400, "Enter the date of birth for a baby under 1 year");
  return { ageYears: whole(body.ageYears, "Age", 1, 130), ageOn: today() };
}

/** Reads only the fields that were sent. */
function readPatient(body: Body): Partial<IPatient> {
  const patient: Partial<IPatient> = {};
  if ("name" in body) {
    patient.name = required(body.name, "Enter the patient's name", 100);
    patient.nameKey = nameKeyOf(patient.name) || fail(400, "Enter the patient's name");
  }
  if ("sex" in body) patient.sex = oneOf(body.sex, SEXES, "Sex");
  if ("phone" in body) patient.phone = phoneNumber(body.phone) || fail(400, "Enter a phone number");
  if ("altPhone" in body) patient.altPhone = phoneNumber(body.altPhone);
  if ("guardianName" in body) patient.guardianName = text(body.guardianName, 100);
  if ("address" in body) patient.address = text(body.address, 300);
  if ("city" in body) patient.city = text(body.city, 80);
  if ("pincode" in body) {
    patient.pincode = text(body.pincode, 10);
    if (patient.pincode && !/^[1-9]\d{5}$/.test(patient.pincode)) fail(400, "Enter a 6 digit PIN code");
  }
  if ("bloodGroup" in body) patient.bloodGroup = body.bloodGroup ? oneOf(body.bloodGroup, BLOOD_GROUPS, "Blood group") : undefined;
  if (typeof body.messageConsent === "boolean") patient.messageConsent = body.messageConsent;
  if (body.noticeGiven === true || text(body.noticeGivenAt)) patient.noticeGivenAt = new Date();
  return patient;
}

/** Hides everything except the name and the last 4 digits until a reason is given. */
const masked = (band: ReturnType<typeof patientBand>) => ({ ...band, phone: `XXXXXX${band.phone.slice(-4)}`, bloodGroup: null, allergyStatus: null, allergies: [] });

export const listPatients = handle(async (req, res) => {
  const { orgId: org } = req;
  const { limit, skip } = page(req);
  const q = text(req.query.q, 80);
  const limited = isLimited(req);
  if (q && limited && q.length < 3) fail(400, "Type at least 3 characters");
  const filter: FilterQuery<IPatient> = { org, ...(q ? patientSearch(q) : await patientFilter(req)) };
  const [rows, total, inScope] = await Promise.all([
    Patient.find(filter).sort(q ? { nameKey: 1, _id: 1 } : { createdAt: -1, _id: 1 }).skip(skip).limit(limit).lean(),
    Patient.countDocuments(filter),
    q ? scopeIds(req) : null,
  ]);
  const ids = rows.map((p) => p._id);
  const [visits, admitted] = await Promise.all([
    Appointment.aggregate<{ _id: Types.ObjectId; date: string }>([
      { $match: { org, patient: { $in: ids }, status: { $in: ["waiting", "in_consult", "on_hold", "skipped", "done"] } } },
      { $group: { _id: "$patient", date: { $max: "$date" } } },
    ]),
    Admission.distinct("patient", { org, patient: { $in: ids }, status: { $ne: "discharged" } }),
  ]);
  const lastVisit = new Map(visits.map((v) => [String(v._id), v.date]));
  const inBed = new Set(admitted.map(String));
  const open = inScope ? new Set(inScope.map(String)) : null;
  const items = rows.map((p) => {
    const id = String(p._id);
    const restricted = Boolean(open && !open.has(id));
    const band = patientBand(req, p);
    return { ...(restricted ? masked(band) : band), city: p.city, lastVisitOn: restricted ? null : (lastVisit.get(id) ?? null), admitted: !restricted && inBed.has(id), restricted };
  });
  list(res, items, total, req);
});

export const duplicates = handle(async (req, res) => {
  const digits = text(req.query.phone, 24);
  // The form asks while the user is still typing, so a half-typed number is simply not compared.
  const phone = digits.replace(/\D/g, "").length >= 10 ? phoneNumber(digits) : "";
  const matches = await findDuplicates(req.orgId, { nameKey: nameKeyOf(text(req.query.name, 100)), phone, ...readAge(req.query as Body) });
  ok(res, matches.slice(0, 10).map((m) => ({ patient: patientBand(req, m.row), reason: m.reason })));
});

export const createPatient = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const first = await Patient.findOne({ org, requestKey }).lean();
  if (first) return ok(res, patientView(req, first));

  const { name, sex, phone } = body;
  const values = readPatient({ ...body, name, sex, phone });
  const age = readAge(body);
  if (!age.dob && age.ageYears === undefined) fail(400, "Enter the date of birth or the age");
  if (body.confirmDuplicate !== true) {
    const matches = await findDuplicates(org, { nameKey: values.nameKey!, phone: values.phone!, ...age });
    // A second copy of this form finds the patient the first one just made.
    const same = matches.find((m) => m.row.requestKey === requestKey);
    if (same) return ok(res, patientView(req, same.row));
    if (matches.some((m) => m.strong)) fail(409, "A similar patient already exists. Check before creating a new record.");
  }
  const uhid = `UH${String(await nextNumber(org, "uhid")).padStart(6, "0")}`;
  try {
    const patient = await Patient.create({ ...values, ...age, org, uhid, requestKey });
    await logActivity(req, { action: "create", entity: "patient", entityId: patient._id, summary: `Registered ${uhid}` });
    ok(res, patientView(req, patient.toObject()), 201);
  } catch (err) {
    const same = isDuplicate(err, "requestKey") ? await Patient.findOne({ org, requestKey }).lean() : null;
    if (!same) throw err;
    ok(res, patientView(req, same));
  }
});

export const getPatient = handle(async (req, res) => {
  const { orgId: org, user } = req;
  if (!can(user, "appointments", "create") && !can(user, "bills", "read")) fail(403, "You do not have access to this");
  const patient = (await Patient.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  const mine = { org, patient: patient._id };
  const seesBills = can(user, "bills", "read");
  const [visits, admissions, bills, charges, balance] = await Promise.all([
    Appointment.find(mine).sort({ date: -1, createdAt: -1 }).limit(50).lean(),
    can(user, "admissions", "read") ? Admission.find(mine).sort({ admittedAt: -1 }).limit(50).lean() : [],
    seesBills ? Bill.find(mine).sort({ createdAt: -1 }).limit(50).lean() : [],
    can(user, "charges", "read") ? Charge.find({ ...mine, status: "open" }).sort({ createdAt: 1 }).lean() : [],
    seesBills ? Bill.aggregate<{ total: number }>([{ $match: mine }, { $group: { _id: null, total: { $sum: "$balancePaise" } } }]) : [],
  ]);
  const [appointments, stays, billList] = await Promise.all([appointmentRows(req, visits), admissionRows(req, admissions), billRows(req, bills)]);
  ok(res, {
    patient: patientView(req, patient, { clinical: false }),
    appointments,
    admissions: stays,
    bills: billList,
    openCharges: charges.map(chargeView),
    balancePaise: balance[0]?.total ?? 0,
  });
});

/** Applies a change and answers with the fresh record. Fields given as undefined are removed. */
async function saveChanges(req: Request, id: Types.ObjectId, changes: Partial<IPatient>, summary: string) {
  const entries = Object.entries(changes);
  const $set = Object.fromEntries(entries.filter(([, value]) => value !== undefined));
  const $unset = Object.fromEntries(entries.filter(([, value]) => value === undefined).map(([key]) => [key, 1]));
  const patient = await Patient.findOneAndUpdate({ _id: id, org: req.orgId }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) }, { new: true }).lean();
  if (!patient) return fail(404, "This record was not found.");
  await logActivity(req, { action: "update", entity: "patient", entityId: id, summary: `${summary} ${patient.uhid}` });
  return patient as Lean<IPatient>;
}

export const updatePatient = handle(async (req, res) => {
  const changes = readPatient(req.body);
  const age = readAge(req.body);
  if (age.dob || age.ageYears !== undefined) Object.assign(changes, { dob: age.dob, ageYears: age.ageYears, ageOn: age.ageOn });
  const patient = await saveChanges(req, objectId(req.params.id), changes, "Updated the details of");
  ok(res, patientView(req, patient));
});

export const setAllergies = handle(async (req, res) => {
  const { _id } = await assertPatientAccess(req, req.params.id);
  const allergyStatus = oneOf(req.body.allergyStatus, ALLERGY_STATUSES, "Allergy status");
  const allergies =
    allergyStatus === "listed"
      ? asList(req.body.allergies, 30, "Allergies")
          .map(asObject)
          .map((row) => ({
            substance: required(row.substance, "Enter what the patient is allergic to", 100),
            reaction: text(row.reaction, 200),
            severity: row.severity ? oneOf(row.severity, ALLERGY_SEVERITIES, "Severity") : ("unknown" as const),
          }))
      : [];
  if (allergyStatus === "listed" && !allergies.length) fail(400, "Add at least one allergy");
  ok(res, patientView(req, await saveChanges(req, _id, { allergyStatus, allergies }, "Updated the allergies of")));
});

export const setConditions = handle(async (req, res) => {
  const { _id } = await assertPatientAccess(req, req.params.id);
  const conditions = textList(req.body.conditions, 30, 120, "Conditions");
  ok(res, patientView(req, await saveChanges(req, _id, { conditions }, "Updated the conditions of")));
});

const CHART_PAGE = 50;

export const getChart = handle(async (req, res) => {
  const { orgId: org } = req;
  const raw = text(req.query.before, 40);
  const before = raw ? new Date(raw) : null;
  if (before && Number.isNaN(before.getTime())) fail(400, "Date is not valid");
  const patient = await assertPatientAccess(req, req.params.id, "chart");
  const mine = { org, patient: patient._id };
  const older = before ? { $lt: before } : { $exists: true };
  const [consultations, admissions, orders, vitals, active, trend] = await Promise.all([
    Consultation.find({ ...mine, status: "signed", signedAt: older }).sort({ signedAt: -1 }).limit(CHART_PAGE).lean(),
    Admission.find({ ...mine, admittedAt: older }).sort({ admittedAt: -1 }).limit(CHART_PAGE).lean(),
    can(req.user, "lab-orders", "read") ? LabOrder.find({ ...mine, createdAt: older }).sort({ createdAt: -1 }).limit(CHART_PAGE).lean() : [],
    Vitals.find({ ...mine, at: older }).sort({ at: -1 }).limit(CHART_PAGE).lean(),
    Admission.findOne({ ...mine, status: { $ne: "discharged" } }).lean(),
    Vitals.find({ ...mine, voided: { $exists: false } }).sort({ at: -1 }).limit(30).lean(),
  ]);
  const summaries = can(req.user, "discharge", "read") ? await DischargeSummary.find({ org, admission: { $in: admissions.map((a) => a._id) }, status: "signed" }).lean() : [];
  const [notes, stays, labs, current] = await Promise.all([
    consultationViews(req, consultations),
    admissionRows(req, admissions),
    labOrderViews(req, orders),
    active ? admissionRows(req, [active]) : [],
  ]);
  const discharges = new Map(summaries.map((s) => [String(s.admission), summaryView(s)]));
  const timeline = [
    ...notes.map((consultation, i) => ({ type: "consultation" as const, at: consultations[i].signedAt!, consultation })),
    ...stays.map((admission) => ({ type: "admission" as const, at: admission.admittedAt, admission, discharge: discharges.get(admission._id) ?? null })),
    ...labs.map((order, i) => ({ type: "lab" as const, at: orders[i].createdAt, order })),
    ...vitals.map((row) => ({ type: "vitals" as const, at: row.at, vitals: vitalsView(row) })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, CHART_PAGE);
  const vitalsTrend = trend.reverse().map(vitalsView);
  ok(res, { patient: patientView(req, patient), activeAdmission: current[0] ?? null, latestVitals: vitalsTrend.at(-1) ?? null, vitalsTrend, timeline });
});

/** Opens a chart outside the user's own list for 24 hours. The reason goes to the access log, not into notifications. */
export const requestAccess = handle(async (req, res) => {
  const { orgId: org, user } = req;
  const reason = text(req.body.reason, 300);
  if (reason.length < 5) fail(400, "Give a reason of at least 5 characters");
  const patient = (await Patient.findOne({ _id: objectId(req.params.id), org }).select("uhid").lean()) ?? fail(404, "This record was not found.");
  const expiresAt = new Date(Date.now() + 86_400_000);
  await AccessGrant.create({ org, user: user._id, patient: patient._id, reason, expiresAt });
  const roles = await Role.find({ org, $or: [{ key: OWNER_KEY }, { "permissions.access-log": "read" }] }).select("_id").lean();
  const watchers = await User.find({ org, role: { $in: roles.map((r) => r._id) }, status: "active", _id: { $ne: user._id } }).select("_id").lean();
  await notify({ org, users: watchers.map((w) => w._id), title: "Chart opened with a reason", body: `${user.name} opened ${patient.uhid}, who is not on their list.`, href: `/access-log?patient=${patient._id}` });
  await logActivity(req, { action: "create", entity: "patient-access", entityId: patient._id, summary: `Asked to open the chart of ${patient.uhid}` });
  ok(res, { expiresAt }, 201);
});
