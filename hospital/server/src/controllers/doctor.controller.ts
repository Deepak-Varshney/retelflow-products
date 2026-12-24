import type { Request } from "express";
import type { FilterQuery } from "mongoose";
import Appointment from "../models/appointment.model";
import type { Lean } from "../models/clinicalParts";
import Doctor, { type IDoctor } from "../models/doctor.model";
import User from "../models/user.model";
import { slotDay } from "../services/queue.service";
import { calendarDay, fail, handle, list, objectId, ok, page, paise, rx, text } from "../utils/http";
import { asList, asObject, clockTime, isDuplicate, required, whole, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

async function doctorViews(req: Request, rows: Lean<IDoctor>[]) {
  const users = await User.find({ org: req.orgId, _id: { $in: rows.flatMap((d) => (d.user ? [d.user] : [])) } })
    .select("name")
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return rows.map((d) => ({
    _id: String(d._id),
    name: d.name,
    user: d.user && names.has(String(d.user)) ? { _id: String(d.user), name: names.get(String(d.user))! } : null,
    qualification: d.qualification,
    department: d.department,
    regNo: d.regNo,
    regCouncil: d.regCouncil,
    tokenCode: d.tokenCode,
    room: d.room,
    opdFeePaise: d.opdFeePaise,
    followUpFeePaise: d.followUpFeePaise,
    followUpDays: d.followUpDays,
    slotMinutes: d.slotMinutes,
    schedule: d.schedule,
    leaves: d.leaves,
    active: d.active,
  }));
}

function readSchedule(value: unknown) {
  const blocks = asList(value, 28, "Schedule")
    .map(asObject)
    .map((row) => ({ day: whole(row.day, "Day", 0, 6), from: clockTime(row.from, "Start time"), to: clockTime(row.to, "End time") }))
    .sort((a, b) => a.day - b.day || a.from.localeCompare(b.from));
  blocks.forEach((block, i) => {
    if (block.to <= block.from) fail(400, "Each session must end after it starts");
    if (i && blocks[i - 1].day === block.day && blocks[i - 1].to > block.from) fail(400, "Two sessions on the same day overlap");
  });
  return blocks;
}

/** Reads only the fields that were sent. */
function readDoctor(body: Body): Partial<IDoctor> {
  const doctor: Partial<IDoctor> = {};
  if ("name" in body) doctor.name = required(body.name, "Enter the doctor's name", 100);
  if ("regNo" in body) doctor.regNo = required(body.regNo, "Enter the registration number", 60);
  if ("regCouncil" in body) doctor.regCouncil = required(body.regCouncil, "Enter the medical council", 100);
  if ("qualification" in body) doctor.qualification = text(body.qualification, 150);
  if ("department" in body) doctor.department = text(body.department, 100);
  if ("room" in body) doctor.room = text(body.room, 40);
  if ("tokenCode" in body) {
    doctor.tokenCode = text(body.tokenCode, 3).toUpperCase();
    if (!/^[A-Z]{2,3}$/.test(doctor.tokenCode)) fail(400, "The token code is 2 or 3 letters");
  }
  if ("opdFeePaise" in body) doctor.opdFeePaise = paise(body.opdFeePaise, "OPD fee");
  if ("followUpFeePaise" in body) doctor.followUpFeePaise = paise(body.followUpFeePaise, "Follow-up fee");
  if ("followUpDays" in body) doctor.followUpDays = whole(body.followUpDays, "Follow-up days", 0, 90);
  if ("slotMinutes" in body) doctor.slotMinutes = whole(body.slotMinutes, "Slot length", 5, 60);
  if ("schedule" in body) doctor.schedule = readSchedule(body.schedule);
  if (typeof body.active === "boolean") doctor.active = body.active;
  return doctor;
}

/** The login to link: an id, null to unlink, or undefined when nothing was sent. */
async function readLogin(req: Request) {
  if (!("user" in req.body)) return undefined;
  if (!req.body.user) return null;
  const user = await User.findOne({ _id: objectId(req.body.user, "Login"), org: req.orgId }).select("_id").lean();
  return user?._id ?? fail(400, "This login was not found");
}

function saveError(err: unknown): never {
  if (isDuplicate(err, "tokenCode")) fail(409, "This token code is already used by another doctor.");
  if (isDuplicate(err, "user")) fail(409, "This login is already linked to another doctor.");
  throw err;
}

const findDoctor = async (req: Request) => (await Doctor.findOne({ _id: objectId(req.params.id), org: req.orgId })) ?? fail(404, "This record was not found.");

export const listDoctors = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IDoctor> = { org: req.orgId };
  if (req.query.active === "true" || req.query.active === "false") filter.active = req.query.active === "true";
  if (req.query.q) filter.$or = [{ name: rx(req.query.q) }, { department: rx(req.query.q) }, { tokenCode: rx(req.query.q) }];
  const [rows, total] = await Promise.all([Doctor.find(filter).sort({ active: -1, name: 1, _id: 1 }).skip(skip).limit(limit).lean(), Doctor.countDocuments(filter)]);
  list(res, await doctorViews(req, rows), total, req);
});

export const getDoctor = handle(async (req, res) => {
  const doctor = await findDoctor(req);
  ok(res, (await doctorViews(req, [doctor.toObject()]))[0]);
});

export const createDoctor = handle(async (req, res) => {
  const { name, regNo, regCouncil, tokenCode } = req.body;
  const values = readDoctor({ ...req.body, name, regNo, regCouncil, tokenCode });
  const user = await readLogin(req);
  const doctor = await Doctor.create({ ...values, org: req.orgId, user: user ?? undefined }).catch(saveError);
  if (user) await User.updateOne({ _id: user, org: req.orgId }, { linkedTo: doctor._id });
  await logActivity(req, { action: "create", entity: "doctor", entityId: doctor._id, summary: `Added the doctor ${doctor.name}` });
  ok(res, (await doctorViews(req, [doctor.toObject()]))[0], 201);
});

export const updateDoctor = handle(async (req, res) => {
  const doctor = await findDoctor(req);
  const before = doctor.user;
  const user = await readLogin(req);
  doctor.set(readDoctor(req.body));
  if (user !== undefined) doctor.set("user", user ?? undefined);
  await doctor.save().catch(saveError);
  if (user !== undefined) {
    if (before && !(user && before.equals(user))) await User.updateOne({ _id: before, org: req.orgId, linkedTo: doctor._id }, { linkedTo: null });
    if (user) await User.updateOne({ _id: user, org: req.orgId }, { linkedTo: doctor._id });
  }
  await logActivity(req, { action: "update", entity: "doctor", entityId: doctor._id, summary: `Updated the doctor ${doctor.name}` });
  ok(res, (await doctorViews(req, [doctor.toObject()]))[0]);
});

export const setLeaves = handle(async (req, res) => {
  const doctor = await findDoctor(req);
  const byDate = new Map(
    asList(req.body.leaves, 366, "Leaves")
      .map(asObject)
      .map((row) => [calendarDay(row.date, "Leave date"), text(row.reason, 200)] as const),
  );
  const leaves = [...byDate].map(([date, reason]) => ({ date, reason })).sort((a, b) => a.date.localeCompare(b.date));
  const had = new Set(doctor.leaves.map((leave) => leave.date));
  const added = leaves.map((leave) => leave.date).filter((date) => !had.has(date) && date >= today());
  doctor.set("leaves", leaves);
  await doctor.save();
  const booked = added.length ? await Appointment.countDocuments({ org: req.orgId, doctor: doctor._id, date: { $in: added }, status: "booked" }) : 0;
  await logActivity(req, { action: "update", entity: "doctor", entityId: doctor._id, summary: `Changed the leave of ${doctor.name}` });
  const [data] = await doctorViews(req, [doctor.toObject()]);
  const message = booked ? `Leave saved. ${booked} booked ${booked === 1 ? "patient needs" : "patients need"} a call.` : "Leave saved.";
  res.json({ success: true, message, data });
});

export const getSlots = handle(async (req, res) => {
  const doctor = await findDoctor(req);
  ok(res, await slotDay(req.orgId, doctor.toObject(), req.query.date ? calendarDay(req.query.date) : today()));
});
