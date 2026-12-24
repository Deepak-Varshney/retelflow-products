import type { Request } from "express";
import type { FilterQuery } from "mongoose";
import Consultation, { type IConsultation } from "../models/consultation.model";
import Doctor from "../models/doctor.model";
import Patient from "../models/patient.model";
import Sale from "../models/sale.model";
import { rx } from "../utils/http";
import { addDays, dayRange, today } from "../utils/time";
import { patientBands } from "./patient.service";
import { stockOf } from "./stock.service";

/** Signed prescriptions with medicines. A search without a date looks back 30 days. */
export async function prescriptionsToDispense(req: Request, { date, q, limit = 100 }: { date?: string; q?: string; limit?: number }) {
  const org = req.orgId;
  const filter: FilterQuery<IConsultation> = { org, status: "signed", "items.0": { $exists: true } };
  filter.signedAt = { $gte: dayRange(date ?? addDays(today(), -30)).start, $lt: dayRange(date ?? today()).end };
  if (q) {
    const find = rx(q);
    const patients = await Patient.find({ org, $or: [{ name: find }, { uhid: find }, { phone: find }] }).limit(200).select("_id").lean();
    filter.$or = [{ rxNo: find }, { patient: { $in: patients.map((p) => p._id) } }];
  }
  const found = await Consultation.find(filter).sort({ signedAt: -1 }).limit(limit).select("rxNo patient doctor doctorSnapshot signedAt items").lean();
  const [bands, doctors, stock, sold] = await Promise.all([
    patientBands(req, found.map((c) => c.patient)),
    Doctor.find({ org, _id: { $in: found.map((c) => c.doctor) } }).select("name").lean(),
    stockOf(org, found.flatMap((c) => c.items.flatMap((i) => i.medicine ?? []))),
    Sale.distinct("consultation", { org, state: "posted", consultation: { $in: found.map((c) => c._id) } }),
  ]);
  const names = new Map(doctors.map((d) => [String(d._id), d.name]));
  const dispensed = new Set(sold.map(String));
  return found.map((c) => ({
    consultation: c._id,
    rxNo: c.rxNo ?? "",
    patient: bands.get(String(c.patient)) ?? null,
    doctor: { _id: c.doctor, name: c.doctorSnapshot?.name ?? names.get(String(c.doctor)) ?? "" },
    signedAt: c.signedAt ?? null,
    items: c.items.map((i) => ({
      medicine: i.medicine,
      name: i.name,
      strength: i.strength,
      form: i.form,
      dose: i.dose,
      route: i.route,
      frequency: i.frequency,
      timing: i.timing,
      durationDays: i.durationDays,
      instructions: i.instructions,
      stockUnits: i.medicine ? (stock.get(String(i.medicine))?.units ?? 0) : null,
    })),
    dispensed: dispensed.has(String(c._id)),
  }));
}
