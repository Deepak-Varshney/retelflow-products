import Admission from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Vitals, { VITAL_FIELDS, type IVitals, type VitalField } from "../models/vitals.model";
import { vitalsView } from "../services/clinical.service";
import { assertPatientAccess, linkedDoctor } from "../services/scope.service";
import { fail, handle, objectId, ok, text } from "../utils/http";
import { byUser, isDuplicate, requestKeyOf, required, type Body } from "../utils/input";
import { logActivity } from "../utils/log";

/** Wide limits that only catch typing mistakes. They are not normal ranges. */
const LIMITS: Record<VitalField, { label: string; min: number; max: number; decimals?: true }> = {
  tempF: { label: "Temperature", min: 75, max: 115, decimals: true },
  pulse: { label: "Pulse", min: 10, max: 300 },
  respRate: { label: "Breathing rate", min: 2, max: 120 },
  bpSys: { label: "Upper blood pressure", min: 30, max: 300 },
  bpDia: { label: "Lower blood pressure", min: 10, max: 200 },
  spo2: { label: "Oxygen level", min: 20, max: 100 },
  sugarMgDl: { label: "Sugar", min: 5, max: 1500 },
  weightKg: { label: "Weight", min: 0.3, max: 400, decimals: true },
  heightCm: { label: "Height", min: 20, max: 250, decimals: true },
  painScore: { label: "Pain score", min: 0, max: 10 },
};

function readValues(body: Body) {
  const values: Partial<Record<VitalField, number>> = {};
  for (const key of VITAL_FIELDS) {
    if (text(body[key]) === "") continue;
    const { label, min, max, decimals } = LIMITS[key];
    const n = Number(body[key]);
    if (!Number.isFinite(n) || n < min || n > max || (!decimals && !Number.isInteger(n))) fail(400, `${label} must be from ${min} to ${max}`);
    values[key] = Math.round(n * 10) / 10;
  }
  if (!Object.keys(values).length) fail(400, "Enter at least one value");
  if ((values.bpSys === undefined) !== (values.bpDia === undefined)) fail(400, "Enter both blood pressure values");
  if (values.bpSys !== undefined && values.bpSys <= values.bpDia!) fail(400, "The upper blood pressure must be higher than the lower one");
  return values;
}

export const createVitals = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const patient = await assertPatientAccess(req, body.patient);
  const first = await Vitals.findOne({ org, requestKey, patient: patient._id }).lean();
  if (first) return ok(res, vitalsView(first));

  const values = readValues(body);
  const links: Pick<IVitals, "appointment" | "admission"> = {};
  if (body.appointment) {
    const visit = await Appointment.exists({ _id: objectId(body.appointment, "Visit"), org, patient: patient._id });
    if (!visit) fail(400, "This visit belongs to another patient");
    links.appointment = objectId(body.appointment);
  }
  if (body.admission) {
    const stay = await Admission.exists({ _id: objectId(body.admission, "Admission"), org, patient: patient._id, status: { $ne: "discharged" } });
    if (!stay) fail(409, "This patient has been discharged.");
    links.admission = objectId(body.admission);
  }
  try {
    const vitals = await Vitals.create({ org, patient: patient._id, ...links, ...values, at: new Date(), by: byUser(req), note: text(body.note, 300), requestKey });
    await logActivity(req, { action: "create", entity: "vitals", entityId: vitals._id, summary: `Recorded vitals of ${patient.uhid}` });
    ok(res, vitalsView(vitals.toObject()), 201);
  } catch (err) {
    const same = isDuplicate(err, "requestKey") ? await Vitals.findOne({ org, requestKey }).lean() : null;
    if (!same) throw err;
    ok(res, vitalsView(same));
  }
});

export const voidVitals = handle(async (req, res) => {
  const { orgId: org, user } = req;
  const reason = required(req.body.reason, "Enter a reason", 300);
  const vitals = (await Vitals.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  const patient = await assertPatientAccess(req, vitals.patient);
  const author = vitals.by._id.equals(user._id) && Date.now() - vitals.at.getTime() < 86_400_000;
  if (!author && !(await linkedDoctor(req))) fail(403, "Only the person who recorded this, within 24 hours, or a doctor can take it back.");
  const updated = await Vitals.findOneAndUpdate({ _id: vitals._id, org, voided: { $exists: false } }, { $set: { voided: { reason, by: byUser(req), at: new Date() } } }, { new: true }).lean();
  if (!updated) return fail(409, "This was already taken back.");
  await logActivity(req, { action: "void", entity: "vitals", entityId: vitals._id, summary: `Took back vitals of ${patient.uhid}` });
  ok(res, vitalsView(updated));
});
