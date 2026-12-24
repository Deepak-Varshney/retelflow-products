import type { Request } from "express";
import type { Types } from "mongoose";
import { can } from "../middleware/auth";
import type { IAddendum, IReasoned, Lean, Person } from "../models/clinicalParts";
import type { IConsultation } from "../models/consultation.model";
import type { IDischargeSummary } from "../models/dischargeSummary.model";
import Doctor from "../models/doctor.model";
import type { IDose } from "../models/dose.model";
import type { IMedicationOrder } from "../models/medicationOrder.model";
import type { IProgressNote } from "../models/progressNote.model";
import type { IRxTemplate } from "../models/rxTemplate.model";
import { VITAL_FIELDS, type IVitals, type VitalField } from "../models/vitals.model";
import { patientBands } from "./patient.service";
import { linkedDoctor } from "./scope.service";

/** Response shapes of the clinical records. */

const ref = ({ _id, name }: Person) => ({ _id: String(_id), name });
const reasoned = (r?: IReasoned) => (r ? { reason: r.reason, by: ref(r.by), at: r.at } : null);
const addenda = (rows: IAddendum[]) => rows.map((a) => ({ _id: String(a._id), text: a.text, by: ref(a.by), at: a.at }));

export async function doctorNames(org: Types.ObjectId, ids: (Types.ObjectId | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const rows = unique.length ? await Doctor.find({ org, _id: { $in: unique } }).lean() : [];
  return new Map(rows.map((row) => [String(row._id), row]));
}

export function vitalsView(v: Lean<IVitals>) {
  const values = Object.fromEntries(VITAL_FIELDS.map((key) => [key, v[key] ?? null])) as Record<VitalField, number | null>;
  return {
    _id: String(v._id),
    patient: String(v.patient),
    appointment: v.appointment ? String(v.appointment) : null,
    admission: v.admission ? String(v.admission) : null,
    at: v.at,
    by: ref(v.by),
    ...values,
    note: v.note,
    voided: reasoned(v.voided),
  };
}

/** The private note is only for the doctor who wrote it. Complaint, history, findings and diagnosis need chart access. */
export async function consultationViews(req: Request, rows: Lean<IConsultation>[]) {
  const [bands, doctors, me] = await Promise.all([
    patientBands(req, rows.map((c) => c.patient)),
    doctorNames(req.orgId, rows.map((c) => c.doctor)),
    linkedDoctor(req),
  ]);
  const clinical = can(req.user, "clinical", "read");
  return rows.map((c) => {
    const live = doctors.get(String(c.doctor));
    const signer = c.doctorSnapshot ?? live;
    return {
      _id: String(c._id),
      rxNo: c.rxNo ?? null,
      appointment: String(c.appointment),
      patient: bands.get(String(c.patient))!,
      doctor: {
        _id: String(c.doctor),
        name: signer?.name ?? "",
        qualification: signer?.qualification ?? "",
        department: signer?.department ?? live?.department ?? "",
        regNo: signer?.regNo ?? "",
        regCouncil: signer?.regCouncil ?? "",
      },
      date: c.date,
      complaint: clinical ? c.complaint : "",
      history: clinical ? c.history : "",
      examination: clinical ? c.examination : "",
      diagnoses: clinical ? c.diagnoses : [],
      items: c.items,
      advice: c.advice,
      followUpOn: c.followUpOn ?? null,
      privateNote: me?.equals(c.doctor) ? c.privateNote : "",
      status: c.status,
      signedAt: c.signedAt ?? null,
      allergyAck: c.allergyAck ?? null,
      addenda: addenda(c.addenda),
      version: c.version,
    };
  });
}

export const templateView = (t: Lean<IRxTemplate>) => ({ _id: String(t._id), name: t.name, diagnoses: t.diagnoses, items: t.items, advice: t.advice, updatedAt: t.updatedAt });

export const orderView = (o: Lean<IMedicationOrder>) => ({
  _id: String(o._id),
  admission: String(o.admission),
  medicine: o.medicine ? String(o.medicine) : null,
  name: o.name,
  dose: o.dose,
  route: o.route,
  times: o.times,
  asNeeded: o.asNeeded,
  startOn: o.startOn,
  endOn: o.endOn ?? null,
  instructions: o.instructions,
  orderedBy: ref(o.orderedBy),
  orderedAt: o.orderedAt,
  status: o.status,
  stopped: reasoned(o.stopped),
});

export const doseView = (d: Lean<IDose>) => ({
  _id: String(d._id),
  order: String(d.order),
  date: d.date,
  time: d.time ?? null,
  status: d.status,
  givenAt: d.givenAt,
  by: ref(d.by),
  note: d.note,
});

export const noteView = (n: Lean<IProgressNote>) => ({ _id: String(n._id), kind: n.kind, text: n.text, by: ref(n.by), at: n.createdAt, addenda: addenda(n.addenda) });

export const summaryView = (s: Lean<IDischargeSummary>) => ({
  _id: String(s._id),
  admission: String(s.admission),
  dischargeType: s.dischargeType,
  finalDiagnosis: s.finalDiagnosis,
  presentingHistory: s.presentingHistory,
  hospitalCourse: s.hospitalCourse,
  procedures: s.procedures,
  investigations: s.investigations,
  conditionAtDischarge: s.conditionAtDischarge,
  items: s.items,
  advice: s.advice,
  followUpOn: s.followUpOn ?? null,
  status: s.status,
  signedBy: s.signedBy ? { ...ref(s.signedBy), regNo: s.signedBy.regNo } : null,
  signedAt: s.signedAt ?? null,
  allergyAck: s.allergyAck ?? null,
  addenda: addenda(s.addenda),
  version: s.version,
});
