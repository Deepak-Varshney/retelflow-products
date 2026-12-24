import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import ActivityLog from "../models/activityLog.model";
import { nextNumber } from "../models/counter.model";
import Enquiry, { ENQUIRY_SOURCES, ENQUIRY_STAGES, type IEnquiry } from "../models/enquiry.model";
import Institution from "../models/institution.model";
import Level from "../models/level.model";
import Programme from "../models/programme.model";
import { GENDERS } from "../models/student.model";
import User from "../models/user.model";
import { enquiryDetail, enquiryRows } from "../services/enquiry.service";
import { emailAddress, mobile } from "../services/people.service";
import { required } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { dayRange, today } from "../utils/time";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");
const enquiryNo = async (org: Id) => `ENQ-${String(await nextNumber(org, "enquiry")).padStart(5, "0")}`;

// ── Public form ─────────────────────────────────────────────

async function openForm(slug: unknown) {
  const enquirySlug = text(slug, 60).toLowerCase();
  const institution = enquirySlug ? await Institution.findOne({ enquirySlug, enquiryOpen: true }, "org name type address phone").lean() : null;
  return institution ?? fail(404, "This enquiry form is not open.");
}

export const publicForm = handle(async (req, res) => {
  const { org, name, type, address, phone } = await openForm(req.params.slug);
  const [levels, programmes] = await Promise.all([Level.find({ org }, "name programme order").lean(), Programme.find({ org, active: true }, "name order").lean()]);
  const programmeOf = new Map(programmes.map((p) => [String(p._id), p]));
  const items = levels
    .flatMap((l) => {
      const programme = programmeOf.get(String(l.programme));
      return programme ? [{ _id: l._id, name: type === "college" ? `${programme.name} ${l.name}` : l.name, rank: programme.order * 1000 + l.order }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ _id, name: label }) => ({ _id, name: label }));
  ok(res, { institution: { name, type, address, phone }, levels: items });
});

export const submitPublic = handle(async (req, res) => {
  const { body } = req;
  const { org } = await openForm(req.params.slug);
  // Bots fill the hidden field. They get an answer that looks real.
  if (text(body.website)) return ok(res, { number: `ENQ-${String(Math.floor(Math.random() * 90000) + 10000)}` }, 201);
  if (body.consent !== true) fail(400, "Please agree to be contacted about this enquiry");
  const fields = {
    studentName: required(body.studentName, "Student name", 100),
    guardianName: required(body.guardianName, "Parent or guardian name", 100),
    phone: mobile(body.phone),
    email: emailAddress(body.email),
    level: objectId(body.level, "Class"),
    previousSchool: text(body.previousSchool, 160),
  };
  if (!(await Level.exists({ _id: fields.level, org }))) fail(400, "Choose a class");
  const day = today();
  const { start, end } = dayRange(day);
  const sent = await Enquiry.countDocuments({ org, phone: fields.phone, source: "website", createdAt: { $gte: start, $lt: end } });
  if (sent >= 3) fail(429, "You have already sent an enquiry today. The office will call you.");
  const message = text(body.message, 1000);
  const enquiry = await Enquiry.create({
    ...fields,
    org,
    number: await enquiryNo(org),
    source: "website",
    followUpOn: day,
    notes: message ? [{ text: message, by: fields.guardianName, at: new Date() }] : [],
  });
  await ActivityLog.create({ org, userName: "Enquiry form", action: "create", entity: "enquiry", entityId: String(enquiry._id), summary: `New enquiry ${enquiry.number} for ${enquiry.studentName}`, ip: req.ip }).catch((err) =>
    console.error("Activity log failed:", err),
  );
  ok(res, { number: enquiry.number }, 201);
});

// ── Desk ────────────────────────────────────────────────────

export const listEnquiries = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { q, stage, source, due } = req.query;
  const filter: FilterQuery<IEnquiry> = { org: req.orgId };
  if (stage) filter.stage = oneOf(stage, ENQUIRY_STAGES, "Stage");
  if (source) filter.source = oneOf(source, ENQUIRY_SOURCES, "Source");
  if (due === "today") {
    filter.followUpOn = { $gt: "", $lte: today() };
    if (!stage) filter.stage = { $nin: ["enrolled", "lost"] };
  }
  if (q) filter.$or = [{ studentName: rx(q) }, { guardianName: rx(q) }, { phone: rx(q) }, { number: rx(q) }];
  const [docs, total] = await Promise.all([
    Enquiry.find(filter, "-notes")
      .sort(due === "today" ? { followUpOn: 1, _id: 1 } : { createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Enquiry.countDocuments(filter),
  ]);
  list(res, await enquiryRows(req.orgId, docs), total, req);
});

/** Reads only the fields that were sent. */
async function readFields(req: Request) {
  const { body, orgId: org } = req;
  const set: Partial<IEnquiry> = {};
  if ("studentName" in body) set.studentName = required(body.studentName, "Student name", 100);
  if ("guardianName" in body) set.guardianName = required(body.guardianName, "Parent or guardian name", 100);
  if ("phone" in body) set.phone = mobile(body.phone);
  if ("email" in body) set.email = emailAddress(body.email);
  if ("dob" in body) set.dob = body.dob ? calendarDay(body.dob, "Date of birth") : null;
  if ("gender" in body) set.gender = body.gender ? oneOf(body.gender, GENDERS, "Gender") : null;
  if ("level" in body) {
    set.level = body.level ? objectId(body.level, "Class") : null;
    if (set.level && !(await Level.exists({ _id: set.level, org }))) missing();
  }
  if ("source" in body) set.source = oneOf(body.source, ENQUIRY_SOURCES, "Source");
  if ("followUpOn" in body) set.followUpOn = body.followUpOn ? calendarDay(body.followUpOn, "Follow-up date") : null;
  if ("assignedTo" in body) {
    set.assignedTo = body.assignedTo ? objectId(body.assignedTo, "Person") : null;
    if (set.assignedTo && !(await User.exists({ _id: set.assignedTo, org, status: "active" }))) missing();
  }
  if ("address" in body) set.address = text(body.address, 300);
  if ("previousSchool" in body) set.previousSchool = text(body.previousSchool, 160);
  if ("lostReason" in body) set.lostReason = text(body.lostReason, 200);
  if ("stage" in body) {
    set.stage = oneOf(body.stage, ENQUIRY_STAGES, "Stage");
    if (set.stage === "enrolled") fail(400, "Admit the student to mark this enquiry as enrolled.");
  }
  return set;
}

export const createEnquiry = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const fields = await readFields(req);
  required(body.studentName, "Student name");
  required(body.guardianName, "Parent or guardian name");
  mobile(body.phone);
  if (fields.stage === "lost" && !fields.lostReason) fail(400, "Add a reason for losing this enquiry");
  const note = text(body.note, 1000);
  const enquiry = await Enquiry.create({ ...fields, org, number: await enquiryNo(org), notes: note ? [{ text: note, by: req.user.name, at: new Date() }] : [] });
  await logActivity(req, { action: "create", entity: "enquiry", entityId: enquiry._id, summary: `Added the enquiry ${enquiry.number} for ${enquiry.studentName}` });
  ok(res, await enquiryDetail(org, enquiry.toObject()), 201);
});

const findEnquiry = async (req: Request) => (await Enquiry.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? missing();

export const getEnquiry = handle(async (req, res) => ok(res, await enquiryDetail(req.orgId, await findEnquiry(req))));

export const updateEnquiry = handle(async (req, res) => {
  const org = req.orgId;
  const before = await findEnquiry(req);
  const set = await readFields(req);
  if (set.stage === "lost" && !(set.lostReason ?? before.lostReason)) fail(400, "Add a reason for losing this enquiry");
  if (set.stage === "lost") set.followUpOn = null;
  // An admission may finish while this form is open, so the stage is checked again in the filter.
  const guard = set.stage ? { stage: { $ne: "enrolled" as const } } : {};
  const after = await Enquiry.findOneAndUpdate({ _id: before._id, org, ...guard }, { $set: set }, { new: true }).lean();
  if (!after) return fail(409, "This enquiry is already enrolled.");
  const moved = after.stage !== before.stage;
  await logActivity(req, {
    action: "update",
    entity: "enquiry",
    entityId: after._id,
    summary: moved ? `Moved the enquiry ${after.number} from ${before.stage} to ${after.stage}` : `Changed the enquiry ${after.number}`,
  });
  ok(res, await enquiryDetail(org, after));
});

export const deleteEnquiry = handle(async (req, res) => {
  const enquiry = await findEnquiry(req);
  const { deletedCount } = await Enquiry.deleteOne({ _id: enquiry._id, org: req.orgId, stage: { $ne: "enrolled" } });
  if (!deletedCount) fail(409, "This enquiry became an admission and cannot be deleted.");
  await logActivity(req, { action: "delete", entity: "enquiry", entityId: enquiry._id, summary: `Deleted the enquiry ${enquiry.number} for ${enquiry.studentName}` });
  ok(res, { ok: true });
});

export const addNote = handle(async (req, res) => {
  const note = { text: required(req.body.text, "Note", 1000), by: req.user.name, at: new Date() };
  const enquiry = (await Enquiry.findOneAndUpdate({ _id: objectId(req.params.id), org: req.orgId }, { $push: { notes: note } }, { new: true }).lean()) ?? missing();
  await logActivity(req, { action: "update", entity: "enquiry", entityId: enquiry._id, summary: `Added a note to the enquiry ${enquiry.number}` });
  ok(res, await enquiryDetail(req.orgId, enquiry));
});
