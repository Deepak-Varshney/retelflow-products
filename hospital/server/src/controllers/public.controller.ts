import Appointment from "../models/appointment.model";
import Doctor from "../models/doctor.model";
import Org from "../models/org.model";
import Patient from "../models/patient.model";
import { byQueue, doctorsOn, tokenLabel } from "../services/queue.service";
import { fail, handle, ok, text } from "../utils/http";
import { addDays, today } from "../utils/time";

/** Pages without a login. They show token labels, never who the other patients are. */

const TITLE = /^(mr|mrs|ms|miss|dr|master|baby|shri|smt|kumari)\.?$/i;
const firstNameOf = (name: string) => {
  const words = name.trim().split(/\s+/);
  return words.find((word) => !TITLE.test(word)) ?? words[0];
};

export const tokenStatus = handle(async (req, res) => {
  const code = text(req.params.code, 40);
  const visit = /^[\w-]{22}$/.test(code) ? await Appointment.findOne({ trackCode: code }).lean() : null;
  if (!visit) return fail(404, "This link is not valid.");
  if (today() > addDays(visit.date, 1)) fail(410, "This visit is over.");
  const { org, doctor: doctorId, date } = visit;
  const [hospital, doctor, patient, queue] = await Promise.all([
    Org.findOne({ _id: org, status: "active" }).select("name phone").lean(),
    Doctor.findOne({ _id: doctorId, org }).select("name room tokenCode slotMinutes").lean(),
    Patient.findOne({ _id: visit.patient, org }).select("name").lean(),
    Appointment.find({ org, doctor: doctorId, date, status: { $in: ["waiting", "in_consult"] } })
      .select("status priority queueAt tokenNo")
      .lean(),
  ]);
  if (!hospital || !doctor || !patient) return fail(404, "This link is not valid.");
  const waiting = queue.filter((v) => v.status === "waiting").sort(byQueue);
  const ahead = visit.status === "waiting" ? Math.max(waiting.findIndex((v) => v._id.equals(visit._id)), 0) : 0;
  ok(res, {
    hospitalName: hospital.name,
    hospitalPhone: hospital.phone ?? "",
    firstName: firstNameOf(patient.name),
    tokenLabel: tokenLabel(doctor.tokenCode, visit.tokenNo),
    doctorName: doctor.name,
    room: doctor.room,
    date,
    slot: visit.slot ?? null,
    status: visit.status,
    nowServing: tokenLabel(doctor.tokenCode, queue.find((v) => v.status === "in_consult")?.tokenNo),
    ahead,
    aboutMinutes: visit.status === "waiting" ? ahead * doctor.slotMinutes : null,
    updatedAt: new Date(),
  });
});

export const display = handle(async (req, res) => {
  const slug = text(req.params.code, 80).toLowerCase();
  const org = slug ? await Org.findOne({ slug, status: "active" }).select("name").lean() : null;
  if (!org) return fail(404, "This link is not valid.");
  const date = today();
  const [doctors, queue] = await Promise.all([
    doctorsOn(org._id, date),
    Appointment.find({ org: org._id, date, status: { $in: ["waiting", "in_consult"] } })
      .select("doctor status priority queueAt tokenNo")
      .lean(),
  ]);
  ok(res, {
    hospitalName: org.name,
    doctors: doctors.map((doctor) => {
      const own = queue.filter((v) => v.doctor.equals(doctor._id)).sort(byQueue);
      const label = (v?: (typeof own)[number]) => tokenLabel(doctor.tokenCode, v?.tokenNo);
      return {
        name: doctor.name,
        room: doctor.room,
        nowServing: label(own.find((v) => v.status === "in_consult")),
        next: own
          .filter((v) => v.status === "waiting")
          .slice(0, 5)
          .flatMap((v) => label(v) ?? []),
      };
    }),
    updatedAt: new Date(),
  });
});
