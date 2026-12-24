import type { Request } from "express";
import type { Types } from "mongoose";
import { BED_STATUSES, WARD_TYPES } from "../config/lists";
import { can } from "../middleware/auth";
import Admission from "../models/admission.model";
import Bed, { type IBed } from "../models/bed.model";
import type { Lean } from "../models/clinicalParts";
import User from "../models/user.model";
import Ward, { type IWard } from "../models/ward.model";
import { admissionRows, bedCounts, type AdmissionRow } from "../services/admission.service";
import { fail, handle, objectId, ok, oneOf, paise, text } from "../utils/http";
import { asList, isDuplicate, required, textList, type Body } from "../utils/input";
import { logActivity } from "../utils/log";

async function wardViews(req: Request, wards: Lean<IWard>[]) {
  const [nurses, counts] = await Promise.all([
    User.find({ org: req.orgId, _id: { $in: wards.flatMap((w) => w.nurses) } })
      .select("name")
      .lean(),
    Bed.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { org: req.orgId, ward: { $in: wards.map((w) => w._id) } } }, { $group: { _id: "$ward", count: { $sum: 1 } } }]),
  ]);
  const names = new Map(nurses.map((n) => [String(n._id), n.name]));
  const beds = new Map(counts.map((c) => [String(c._id), c.count]));
  return wards.map((w) => ({
    _id: String(w._id),
    name: w.name,
    type: w.type,
    floor: w.floor,
    ratePaise: w.ratePaise,
    nurses: w.nurses.filter((id) => names.has(String(id))).map((id) => ({ _id: String(id), name: names.get(String(id))! })),
    active: w.active,
    bedCount: beds.get(String(w._id)) ?? 0,
  }));
}

const bedView = (b: Lean<IBed>, a?: AdmissionRow) => ({
  _id: String(b._id),
  ward: String(b.ward),
  label: b.label,
  status: b.status,
  note: b.note,
  occupant: a ? { admission: a._id, ipdNo: a.ipdNo, patient: a.patient, doctor: a.doctor, admittedAt: a.admittedAt, status: a.status } : null,
});

async function bedWithOccupant(req: Request, bed: Lean<IBed>) {
  const admission = bed.admission && can(req.user, "admissions", "read") ? await Admission.findOne({ _id: bed.admission, org: req.orgId, status: { $ne: "discharged" } }).lean() : null;
  return bedView(bed, admission ? (await admissionRows(req, [admission]))[0] : undefined);
}

async function readWard(req: Request, body: Body): Promise<Partial<IWard>> {
  const ward: Partial<IWard> = {};
  if ("name" in body) ward.name = required(body.name, "Enter the ward name", 80);
  if ("type" in body) ward.type = oneOf(body.type, WARD_TYPES, "Ward type");
  if ("floor" in body) ward.floor = text(body.floor, 40);
  if ("ratePaise" in body) ward.ratePaise = paise(body.ratePaise, "Daily rate");
  if ("nurses" in body) {
    const ids = [...new Set(asList(body.nurses, 100, "Nurses").map((id) => String(objectId(id, "Nurse"))))].map((id) => objectId(id));
    if ((await User.countDocuments({ org: req.orgId, _id: { $in: ids } })) !== ids.length) fail(400, "A nurse was not found");
    ward.nurses = ids;
  }
  if (typeof body.active === "boolean") ward.active = body.active;
  return ward;
}

function saveError(err: unknown): never {
  if (isDuplicate(err)) fail(409, "A ward with this name already exists.");
  throw err;
}

export const listWards = handle(async (req, res) => {
  ok(res, await wardViews(req, await Ward.find({ org: req.orgId }).sort({ active: -1, name: 1 }).lean()));
});

export const createWard = handle(async (req, res) => {
  const { name, type } = req.body;
  const ward = await Ward.create({ ...(await readWard(req, { ...req.body, name, type })), org: req.orgId }).catch(saveError);
  await logActivity(req, { action: "create", entity: "ward", entityId: ward._id, summary: `Added the ward ${ward.name}` });
  ok(res, (await wardViews(req, [ward.toObject()]))[0], 201);
});

export const updateWard = handle(async (req, res) => {
  const ward = (await Ward.findOne({ _id: objectId(req.params.id), org: req.orgId })) ?? fail(404, "This record was not found.");
  const before = { name: ward.name, ratePaise: ward.ratePaise, active: ward.active };
  ward.set(await readWard(req, req.body));
  if (before.active && !ward.active && (await Bed.exists({ org: req.orgId, ward: ward._id, status: "occupied" }))) fail(409, "Move the patients out of this ward first.");
  await ward.save().catch(saveError);
  await logActivity(req, { action: "update", entity: "ward", entityId: ward._id, summary: `Updated the ward ${ward.name}`, before, after: { name: ward.name, ratePaise: ward.ratePaise, active: ward.active } });
  ok(res, (await wardViews(req, [ward.toObject()]))[0]);
});

export const addBeds = handle(async (req, res) => {
  const ward = (await Ward.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean()) ?? fail(404, "This record was not found.");
  const labels = textList(req.body.labels, 50, 20, "Beds");
  if (!labels.length) fail(400, "Enter at least one bed label");
  const taken = await Bed.find({ org: req.orgId, ward: ward._id, label: { $in: labels } }).select("label").lean();
  if (taken.length) fail(409, `Already in this ward: ${taken.map((b) => b.label).join(", ")}`);
  const beds = await Bed.insertMany(labels.map((label) => ({ org: req.orgId, ward: ward._id, label })));
  await logActivity(req, { action: "create", entity: "bed", entityId: ward._id, summary: `Added ${beds.length} beds to ${ward.name}` });
  ok(res, beds.map((bed) => bedView(bed.toObject())), 201);
});

export const board = handle(async (req, res) => {
  const { orgId: org } = req;
  const wards = await Ward.find({ org, active: true, ...(req.query.ward ? { _id: objectId(req.query.ward, "Ward") } : {}) })
    .sort({ name: 1 })
    .lean();
  const ids = wards.map((w) => w._id);
  const [views, beds, counts, admissions] = await Promise.all([
    wardViews(req, wards),
    Bed.find({ org, ward: { $in: ids } }).lean(),
    bedCounts(org, ids),
    can(req.user, "admissions", "read") ? Admission.find({ org, ward: { $in: ids }, status: { $ne: "discharged" } }).lean() : [],
  ]);
  const occupants = new Map((await admissionRows(req, admissions)).map((row) => [row.bed._id, row]));
  const cards = beds
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))
    .map((bed) => bedView(bed, bed.status === "occupied" ? occupants.get(String(bed._id)) : undefined));
  ok(res, { wards: views.map((ward) => ({ ...ward, beds: cards.filter((bed) => bed.ward === ward._id) })), counts });
});

/** What a bed may be changed to by hand. Occupied beds are handled apart. */
const MANUAL: Record<string, string[]> = { cleaning: ["free"], free: ["blocked"], blocked: ["free"] };

export const updateBed = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const bed = (await Bed.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  const set: Partial<IBed> = {};
  if ("note" in body) set.note = text(body.note, 200);
  if ("label" in body) set.label = required(body.label, "Enter the bed label", 20);
  let unset = {};
  if (body.status && body.status !== bed.status) {
    const status = oneOf(body.status, BED_STATUSES, "Status");
    if (bed.status === "occupied") {
      if (status !== "cleaning" && status !== "free") fail(409, "This bed has a patient. Transfer or discharge them first.");
      if (bed.admission && (await Admission.exists({ _id: bed.admission, org, status: { $ne: "discharged" } }))) fail(409, "This bed has a patient. Transfer or discharge them first.");
      unset = { $unset: { admission: 1 } };
    } else if (!MANUAL[bed.status].includes(status)) fail(409, "This change is not possible for the bed's current status.");
    set.status = status;
  }
  // The status is part of the filter, so an admission made in the same second wins.
  const updated = await Bed.findOneAndUpdate({ _id: bed._id, org, status: bed.status, admission: bed.admission ?? null }, { $set: set, ...unset }, { new: true })
    .lean()
    .catch((err) => (isDuplicate(err) ? fail(409, "This label is already used in the ward.") : Promise.reject(err)));
  if (!updated) return fail(409, "This bed has changed. Refresh the board.");
  await logActivity(req, { action: "update", entity: "bed", entityId: bed._id, summary: set.status ? `Bed ${updated.label} set to ${set.status}` : `Updated bed ${updated.label}` });
  ok(res, await bedWithOccupant(req, updated));
});

export const deleteBed = handle(async (req, res) => {
  const { orgId: org } = req;
  const bed = (await Bed.findOne({ _id: objectId(req.params.id), org }).lean()) ?? fail(404, "This record was not found.");
  if (bed.status !== "free" || (await Admission.exists({ org, "stays.bed": bed._id }))) fail(409, "This bed has history. Block it instead.");
  const gone = await Bed.deleteOne({ _id: bed._id, org, status: "free" });
  if (!gone.deletedCount) fail(409, "This bed has history. Block it instead.");
  await logActivity(req, { action: "delete", entity: "bed", entityId: bed._id, summary: `Removed bed ${bed.label}` });
  ok(res, { _id: bed._id });
});
