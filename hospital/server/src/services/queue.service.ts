import type { Request } from "express";
import type { Types } from "mongoose";
import type { AppointmentPriority } from "../config/lists";
import Appointment, { type IAppointment } from "../models/appointment.model";
import type { Lean } from "../models/clinicalParts";
import Consultation from "../models/consultation.model";
import Doctor, { type IDoctor } from "../models/doctor.model";
import Vitals from "../models/vitals.model";
import { momentOf, toClock, toMinutes } from "../utils/input";
import { addDays, minutesNow, today, weekday } from "../utils/time";
import { paidSources } from "./charge.service";
import { doctorNames } from "./clinical.service";
import { pendingLabAppointments } from "./lab.service";
import { patientBands } from "./patient.service";
import { visitFilter } from "./scope.service";

export const tokenLabel = (code: string | undefined, no: number | undefined) => (code && no ? `${code}-${no}` : null);

export async function appointmentRows(req: Request, visits: Lean<IAppointment>[]) {
  if (!visits.length) return [];
  const { orgId: org } = req;
  const ids = visits.map((v) => v._id);
  const [bands, doctors, withVitals, pendingLab, paid] = await Promise.all([
    patientBands(req, visits.map((v) => v.patient)),
    doctorNames(org, visits.map((v) => v.doctor)),
    Vitals.distinct("appointment", { org, appointment: { $in: ids }, voided: { $exists: false } }),
    pendingLabAppointments(org, ids),
    paidSources(org, "opd", ids),
  ]);
  const hasVitals = new Set(withVitals.map(String));
  return visits.map((v) => {
    const id = String(v._id);
    const doctor = doctors.get(String(v.doctor));
    return {
      _id: id,
      patient: bands.get(String(v.patient))!,
      doctor: { _id: String(v.doctor), name: doctor?.name ?? "" },
      date: v.date,
      slot: v.slot ?? null,
      walkIn: v.walkIn,
      tokenNo: v.tokenNo ?? null,
      tokenLabel: tokenLabel(doctor?.tokenCode, v.tokenNo),
      priority: v.priority,
      status: v.status,
      reason: v.reason,
      isFollowUp: v.isFollowUp,
      arrivedAt: v.arrivedAt ?? null,
      startedAt: v.startedAt ?? null,
      doneAt: v.doneAt ?? null,
      hasVitals: hasVitals.has(id),
      hasPendingLab: pendingLab.has(id),
      feePaise: v.feePaise,
      feePaid: v.feePaise === 0 || paid.has(id),
      trackPath: `/t/${v.trackCode}`,
    };
  });
}

const SENIOR_LEAD = 15 * 60_000;

/** The slot time when the patient came within the grace period, otherwise the arrival time. Seniors move 15 minutes ahead. */
export function queueTime({ date, slot, priority, arrivedAt, graceMinutes }: { date: string; slot?: string; priority: AppointmentPriority; arrivedAt: Date; graceMinutes: number }) {
  const slotAt = slot ? momentOf(date, slot).getTime() : null;
  const base = slotAt !== null && arrivedAt.getTime() <= slotAt + graceMinutes * 60_000 ? slotAt : arrivedAt.getTime();
  return new Date(base - (priority === "senior" ? SENIOR_LEAD : 0));
}

type QueuePlace = Pick<IAppointment, "priority" | "queueAt" | "tokenNo">;

/** Emergency first, then place in the queue, then token. */
export const byQueue = (a: QueuePlace, b: QueuePlace) =>
  Number(b.priority === "emergency") - Number(a.priority === "emergency") || (a.queueAt?.getTime() ?? 0) - (b.queueAt?.getTime() ?? 0) || (a.tokenNo ?? 0) - (b.tokenNo ?? 0);

/** Doctors who sit on this day, plus anyone who already has visits. */
export async function doctorsOn(org: Types.ObjectId, date: string, doctorId?: Types.ObjectId | null) {
  if (doctorId) return Doctor.find({ org, _id: doctorId }).lean();
  const busy = await Appointment.distinct("doctor", { org, date, status: { $nin: ["cancelled", "no_show"] } });
  return Doctor.find({ org, $or: [{ active: true, "schedule.day": weekday(date), "leaves.date": { $ne: date } }, { _id: { $in: busy } }] })
    .sort({ name: 1 })
    .lean();
}

export async function queueBoard(req: Request, date: string, doctorId?: Types.ObjectId | null) {
  const { orgId: org } = req;
  const [doctors, scope] = await Promise.all([doctorsOn(org, date, doctorId), visitFilter(req)]);
  const inDay = { org, date, ...scope, doctor: { $in: doctors.map((d) => d._id) } };
  const [visits, done] = await Promise.all([
    Appointment.find({ ...inDay, status: { $in: ["booked", "waiting", "in_consult", "on_hold", "skipped"] } }).lean(),
    Appointment.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { ...inDay, status: "done" } }, { $group: { _id: "$doctor", count: { $sum: 1 } } }]),
  ]);
  const booked = visits.filter((v) => v.status === "booked").sort((a, b) => (a.slot ?? "").localeCompare(b.slot ?? ""));
  const arrived = visits.filter((v) => v.status !== "booked").sort(byQueue);
  const rows = await appointmentRows(req, [...arrived, ...booked]);
  const doneCount = new Map(done.map((d) => [String(d._id), d.count]));
  return {
    date,
    doctors: doctors.map((d) => {
      const own = rows.filter((row) => row.doctor._id === String(d._id));
      const having = (status: string) => own.filter((row) => row.status === status);
      return {
        doctor: { _id: String(d._id), name: d.name, room: d.room, tokenCode: d.tokenCode },
        current: having("in_consult")[0] ?? null,
        waiting: having("waiting"),
        onHold: having("on_hold"),
        skipped: having("skipped"),
        booked: having("booked"),
        doneCount: doneCount.get(String(d._id)) ?? 0,
      };
    }),
  };
}

/** Slot times of a weekday, stepping while the slot still ends inside its block. */
export function slotTimes(doctor: Pick<IDoctor, "schedule" | "slotMinutes">, date: string): string[] {
  const day = weekday(date);
  const times = new Set<string>();
  for (const block of doctor.schedule.filter((b) => b.day === day)) {
    const end = toMinutes(block.to);
    for (let at = toMinutes(block.from); at + doctor.slotMinutes <= end; at += doctor.slotMinutes) times.add(toClock(at));
  }
  return [...times].sort();
}

export const leaveOn = (doctor: Pick<IDoctor, "leaves">, date: string) => doctor.leaves.find((leave) => leave.date === date);

export const isPastSlot = (date: string, slot: string) => date < today() || (date === today() && toMinutes(slot) <= minutesNow());

export async function slotDay(org: Types.ObjectId, doctor: Lean<IDoctor>, date: string) {
  const leave = leaveOn(doctor, date);
  const times = leave || !doctor.active ? [] : slotTimes(doctor, date);
  const [taken, waiting] = await Promise.all([
    Appointment.distinct("slot", { org, doctor: doctor._id, date, slotKey: { $exists: true } }),
    Appointment.countDocuments({ org, doctor: doctor._id, date, status: "waiting" }),
  ]);
  const held = new Set<unknown>(taken);
  return {
    doctor: { _id: String(doctor._id), name: doctor.name },
    date,
    onLeave: Boolean(leave),
    leaveReason: leave?.reason ?? "",
    slots: times.map((time) => ({ time, past: isPastSlot(date, time), available: !held.has(time) && !isPastSlot(date, time) })),
    waiting,
  };
}

/** The visit fee: the follow-up price when this doctor finished a visit within their follow-up days. */
export async function visitFee(org: Types.ObjectId, doctor: Lean<IDoctor>, patient: Types.ObjectId, date: string) {
  const isFollowUp = Boolean(
    await Appointment.exists({ org, patient, doctor: doctor._id, status: "done", date: { $gte: addDays(date, -doctor.followUpDays), $lte: date } }),
  );
  return { isFollowUp, feePaise: isFollowUp ? doctor.followUpFeePaise : doctor.opdFeePaise };
}

/** Signed visits whose follow-up day falls in the range. */
export async function followUpsDue(req: Request, from: string, to: string, only?: Types.ObjectId) {
  const { orgId: org } = req;
  const due = await Consultation.find({ org, status: "signed", ...(only ? { _id: only } : {}), followUpOn: { $gte: from, $lte: to } })
    .select("patient doctor date followUpOn remindedAt")
    .sort({ followUpOn: 1, _id: 1 })
    .limit(500)
    .lean();
  if (!due.length) return [];
  const firstDay = due.reduce((min, c) => (c.date < min ? c.date : min), due[0].date);
  const [bands, doctors, later] = await Promise.all([
    patientBands(req, due.map((c) => c.patient)),
    doctorNames(org, due.map((c) => c.doctor)),
    Appointment.find({ org, patient: { $in: due.map((c) => c.patient) }, status: { $nin: ["cancelled", "no_show"] }, date: { $gt: firstDay } })
      .select("patient doctor date")
      .lean(),
  ]);
  const visits = new Map<string, string[]>();
  for (const v of later) {
    const key = `${v.patient}:${v.doctor}`;
    visits.set(key, [...(visits.get(key) ?? []), v.date]);
  }
  return due.map((c) => ({
    consultation: String(c._id),
    patient: bands.get(String(c.patient))!,
    doctor: { _id: String(c.doctor), name: doctors.get(String(c.doctor))?.name ?? "" },
    followUpOn: c.followUpOn!,
    booked: (visits.get(`${c.patient}:${c.doctor}`) ?? []).some((date) => date > c.date),
    remindedAt: c.remindedAt ?? null,
  }));
}
