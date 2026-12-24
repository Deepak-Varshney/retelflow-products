import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { LAB_ORDER_STATUSES, LAB_PRIORITIES, RESULT_KINDS, SEXES } from "../config/lists";
import { can } from "../middleware/auth";
import Appointment from "../models/appointment.model";
import Doctor from "../models/doctor.model";
import LabOrder, { type ILabOrder } from "../models/labOrder.model";
import LabTest, { type ILabParameter, type ILabTest } from "../models/labTest.model";
import Patient from "../models/patient.model";
import { addCharges, cancelCharge, openAdmission, paidSources } from "../services/charge.service";
import { applyResults, blankResults, labOrderViews, notifyDoctors } from "../services/lab.service";
import { ageDays } from "../services/patient.service";
import { assertPatientAccess, linkedDoctor, logAccess, scopeFilter } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { asList, asObject, byUser, CHANGED_ELSEWHERE, isDuplicate, rangeOf, requestKeyOf, required, textList, versionOf, whole, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { documentNo } from "../utils/money";
import { hasDates, reasonText, rows } from "../utils/requests";
import { dayRange } from "../utils/time";

const NOT_FOUND = "This record was not found.";

/* ---------- Tests ---------- */

const testView = (t: ILabTest) => ({
  _id: t._id,
  name: t.name,
  code: t.code,
  department: t.department,
  sampleType: t.sampleType,
  pricePaise: t.pricePaise,
  parameters: t.parameters,
  active: t.active,
});

export const listTests = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<ILabTest> = { org: req.orgId };
  if (req.query.active) filter.active = req.query.active === "true";
  if (req.query.q) filter.$or = [{ name: rx(req.query.q) }, { code: rx(req.query.q) }];
  const [items, total] = await Promise.all([LabTest.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(), LabTest.countDocuments(filter)]);
  list(res, items.map(testView), total, req);
});

export const searchTests = handle(async (req, res) => {
  const q = rx(req.query.q);
  const items = await LabTest.find({ org: req.orgId, active: true, $or: [{ name: q }, { code: q }] })
    .sort({ name: 1 })
    .limit(20)
    .select("name code sampleType pricePaise")
    .lean();
  ok(res, items.map(({ _id, name, code, sampleType, pricePaise }) => ({ _id, name, code, sampleType, pricePaise })));
});

export const getTest = handle(async (req, res) => {
  const test = await LabTest.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean();
  ok(res, testView(test ?? fail(404, NOT_FOUND)));
});

function rangeLimit(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!["number", "string"].includes(typeof value) || !Number.isFinite(n)) fail(400, `${label} must be a number.`);
  return n;
}

function readParameters(value: unknown): ILabParameter[] {
  const parameters = rows(value, "parameter", 60).map((p) => {
    const name = required(p.name, "Enter a name for every parameter.", 80);
    const kind = oneOf(p.kind, RESULT_KINDS, "Result type");
    const choices = kind === "choice" ? textList(p.choices, 20, 60, "Choices") : [];
    if (kind === "choice" && !choices.length) fail(400, `Add the choices for ${name}.`);
    const ranges = (asList(p.ranges, 20, "Ranges") as Body[]).map((r) => {
      const range = {
        sex: oneOf(r?.sex, ["any", ...SEXES] as const, "Sex"),
        ageFromDays: whole(r.ageFromDays, "Age from", 0, 55_000),
        ageToDays: whole(r.ageToDays, "Age to", 0, 55_000),
        low: rangeLimit(r.low, "Low"),
        high: rangeLimit(r.high, "High"),
        criticalLow: rangeLimit(r.criticalLow, "Critical low"),
        criticalHigh: rangeLimit(r.criticalHigh, "Critical high"),
        text: text(r.text, 200),
      };
      const order = [range.criticalLow, range.low, range.high, range.criticalHigh].filter((n) => n !== null);
      if (range.ageFromDays > range.ageToDays || order.some((n, i) => i > 0 && n < order[i - 1])) fail(400, `Check the ranges of ${name}. They are not in order.`);
      return range;
    });
    const key = text(p.key, 40).toLowerCase().replace(/[^a-z0-9]+/g, "_") || name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
    return { key, name, unit: text(p.unit, 30), kind, choices, decimals: p.decimals === undefined ? 0 : whole(p.decimals, "Decimals", 0, 6), ranges };
  });
  if (new Set(parameters.map((p) => p.key)).size < parameters.length) fail(400, "Two parameters have the same key.");
  return parameters;
}

const TEST_FIELDS: { [K in keyof ILabTest]?: (value: unknown) => ILabTest[K] } = {
  name: (v) => required(v, "Enter a name.", 120),
  code: (v) => required(v, "Enter a code.", 20).toUpperCase(),
  department: (v) => text(v, 60),
  sampleType: (v) => text(v, 60),
  pricePaise: (v) => paise(v, "Price"),
  parameters: readParameters,
  active: (v) => v === true || v === "true",
};

function readTest(body: Body, creating: boolean): Partial<ILabTest> {
  const needed = ["name", "code", "pricePaise", "parameters"];
  return Object.fromEntries(
    Object.entries(TEST_FIELDS)
      .filter(([key]) => key in body || (creating && needed.includes(key)))
      .map(([key, read]) => [key, (read as (v: unknown) => unknown)(body[key])]),
  );
}

const sameCode = (err: unknown): never => (isDuplicate(err) ? fail(409, "This test code is already used.") : Promise.reject(err)) as never;

export const createTest = handle(async (req, res) => {
  const test = await LabTest.create({ org: req.orgId, ...readTest(req.body, true) }).catch(sameCode);
  await logActivity(req, { action: "create", entity: "lab-test", entityId: test._id, summary: `Added lab test ${test.code}` });
  ok(res, testView(test.toObject()), 201);
});

export const updateTest = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  const before = await LabTest.findOne({ _id, org: req.orgId }).lean();
  if (!before) return fail(404, NOT_FOUND);
  const test = await LabTest.findOneAndUpdate({ _id, org: req.orgId }, { $set: readTest(req.body, false) }, { new: true, runValidators: true }).lean().catch(sameCode);
  await logActivity(req, { action: "update", entity: "lab-test", entityId: _id, summary: `Changed lab test ${before.code}`, before: testView(before), after: test && testView(test) });
  ok(res, testView(test ?? fail(404, NOT_FOUND)));
});

/* ---------- Orders ---------- */

const view = async (req: Request, order: ILabOrder | null) => (await labOrderViews(req, [order ?? fail(404, NOT_FOUND)]))[0];

async function loadOrder(req: Request): Promise<ILabOrder> {
  const order = await LabOrder.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean();
  if (!order) return fail(404, NOT_FOUND);
  await assertPatientAccess(req, order.patient);
  return order;
}

const log = (req: Request, order: ILabOrder, action: string, summary: string) => logActivity(req, { action, entity: "lab-order", entityId: order._id, summary: `${summary} ${order.orderNo}` });

export const listOrders = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { query } = req;
  const filter: FilterQuery<ILabOrder> = { org: req.orgId, ...(await scopeFilter(req)) };
  const unseen = query.unseen === "true" || query.unseen === "1";
  if (query.status) filter.status = oneOf(query.status, LAB_ORDER_STATUSES, "Status");
  if (query.priority) filter.priority = oneOf(query.priority, LAB_PRIORITIES, "Priority");
  if (query.admission) filter.admission = objectId(query.admission, "Admission");
  if (query.patient) {
    const patient = objectId(query.patient, "Patient");
    await assertPatientAccess(req, patient);
    filter.patient = patient;
  }
  if (unseen) {
    filter.doctor = (await linkedDoctor(req)) ?? { $exists: true };
    filter.seenAt = { $exists: false };
    filter.status = { $in: ["resulted", "verified"] };
  }
  if (query.q) {
    const q = rx(query.q);
    const patients = await Patient.find({ org: req.orgId, $or: [{ name: q }, { uhid: q }, { phone: q }] }).limit(200).select("_id").lean();
    filter.$or = [{ orderNo: q }, { sampleNo: q }, { patient: { $in: patients.map((p) => p._id) } }];
  }
  // Work left over from earlier days must stay visible, so today is only the default for the plain list.
  if (hasDates(req) || !["status", "priority", "admission", "patient", "unseen", "q"].some((key) => query[key])) {
    const { from, to } = rangeOf(req);
    filter.createdAt = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  }
  const sort: Record<string, 1 | -1> = unseen && can(req.user, "lab-results", "read") ? { hasCritical: -1, createdAt: -1 } : { createdAt: -1 };
  const [items, total] = await Promise.all([LabOrder.find(filter).sort(sort).skip(skip).limit(limit).lean(), LabOrder.countDocuments(filter)]);
  list(res, await labOrderViews(req, items), total, req);
});

/** One charge per test. Repeating it adds nothing. */
const chargeTests = (req: Request, order: ILabOrder) =>
  addCharges(
    order.tests
      .filter((t) => t.pricePaise)
      .map((t) => ({
        org: order.org,
        patient: order.patient,
        visit: order.appointment,
        admission: order.admission,
        doctor: order.doctor,
        labOrder: order._id,
        name: t.name,
        quantity: 1,
        unitPaise: t.pricePaise,
        source: "lab" as const,
        sourceId: `${order._id}:${t.test}`,
        by: byUser(req),
      })),
  );

async function cancelTestCharges(order: ILabOrder) {
  await Promise.all(order.tests.map((t) => cancelCharge(order.org, "lab", `${order._id}:${t.test}`, "Lab order cancelled")));
}

export const createOrder = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const patient = await assertPatientAccess(req, body.patient);
  const repeat = await LabOrder.findOne({ org, requestKey }).lean();
  if (repeat) {
    if (repeat.status !== "cancelled") await chargeTests(req, repeat);
    return ok(res, await view(req, repeat));
  }

  const self = await linkedDoctor(req);
  let doctor: Types.ObjectId | undefined = self ?? undefined;
  if (!doctor && body.doctor) doctor = (await Doctor.findOne({ _id: objectId(body.doctor, "Doctor"), org }).select("_id").lean())?._id ?? fail(400, "Choose a doctor.");
  let appointment: Types.ObjectId | undefined;
  if (body.appointment) {
    const visit = await Appointment.findOne({ _id: objectId(body.appointment, "Appointment"), org, patient: patient._id }).select("doctor").lean();
    if (!visit) return fail(400, "This visit does not belong to the patient.");
    appointment = visit._id;
    doctor ??= visit.doctor;
  }
  let admission: Types.ObjectId | undefined;
  if (body.admission) {
    const stay = await openAdmission(org, objectId(body.admission, "Admission"));
    if (!stay.patient.equals(patient._id)) fail(400, "This admission does not belong to the patient.");
    admission = stay._id;
    doctor ??= stay.doctor;
  }
  const ids = [...new Set(asList(body.tests, 40, "Tests").map((id) => String(objectId(id, "Test"))))];
  if (!ids.length) fail(400, "Choose at least one test.");
  const tests = await LabTest.find({ org, _id: { $in: ids }, active: true }).lean();
  if (tests.length < ids.length) fail(400, "A test is no longer on the list. Choose the tests again.");
  const days = ageDays(patient);
  const byId = new Map(tests.map((t) => [String(t._id), t]));

  let order: ILabOrder;
  try {
    const created = await LabOrder.create({
      org,
      orderNo: await documentNo(org, "lab-order", "LB"),
      patient: patient._id,
      doctor,
      referredBy: text(body.referredBy, 120),
      appointment,
      admission,
      priority: oneOf(body.priority ?? "routine", LAB_PRIORITIES, "Priority"),
      clinicalNote: text(body.clinicalNote, 500),
      tests: ids.map((id) => {
        const t = byId.get(id)!;
        return { test: t._id, name: t.name, sampleType: t.sampleType, pricePaise: t.pricePaise, results: blankResults(t.parameters, patient.sex, days) };
      }),
      by: byUser(req),
      requestKey,
    });
    order = created.toObject();
  } catch (err) {
    const first = isDuplicate(err) ? await LabOrder.findOne({ org, requestKey }).lean() : null;
    if (!first) throw err;
    return ok(res, await view(req, first));
  }
  try {
    await chargeTests(req, order);
  } catch (err) {
    // The final bill closed in between, so the order must not stay without its charges.
    await LabOrder.updateOne({ _id: order._id, org, status: "ordered" }, { status: "cancelled", cancelReason: "The charge could not be added" });
    await cancelTestCharges(order);
    throw err;
  }
  await log(req, order, "create", "Ordered lab tests");
  ok(res, await view(req, order), 201);
});

export const getOrder = handle(async (req, res) => {
  const order = await loadOrder(req);
  await logAccess(req, order.patient, "lab");
  ok(res, await view(req, order));
});

export const collectSample = handle(async (req, res) => {
  const order = await loadOrder(req);
  const { orgId: org } = req;
  if (order.status !== "ordered") fail(409, order.status === "cancelled" ? "This order is cancelled." : "The sample is already collected.");
  if (!order.admission && (await hospitalSettings(org)).labPayFirst) {
    const sources = order.tests.filter((t) => t.pricePaise).map((t) => `${order._id}:${t.test}`);
    if ((await paidSources(org, "lab", sources)).size < sources.length) fail(409, "Collect payment before the sample.");
  }
  const saved = await LabOrder.findOneAndUpdate(
    { _id: order._id, org, status: "ordered" },
    { $set: { status: "collected", sampleNo: await documentNo(org, "lab-sample", "S"), collectedAt: new Date(), collectedBy: byUser(req) }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!saved) return fail(409, "The sample is already collected.");
  await log(req, saved, "update", "Collected the sample for");
  ok(res, await view(req, saved));
});

export const enterResults = handle(async (req, res) => {
  const order = await loadOrder(req);
  const version = versionOf(req.body.version);
  const allowed = ["collected", "resulted"] as const;
  if (order.status === "ordered") fail(409, "Collect the sample first.");
  if (order.status === "verified") fail(409, "This report is verified. Revise it instead.");
  if (order.status === "cancelled") fail(409, "This order is cancelled.");
  if (order.version !== version) fail(409, CHANGED_ELSEWHERE);
  // Results already sent to the doctor can be corrected, but not made incomplete.
  const complete = req.body.final === true || order.status === "resulted";
  const values = applyResults(order, asList(req.body.results, 1000, "Results").map(asObject), complete);
  const saved = await LabOrder.findOneAndUpdate(
    { _id: order._id, org: req.orgId, version, status: { $in: allowed } },
    {
      $set: { ...values, ...("comment" in req.body ? { comment: text(req.body.comment, 1000) } : {}), ...(complete ? { status: "resulted", resultedAt: new Date(), resultedBy: byUser(req) } : {}) },
      // The doctor has to read a value again when it changes after they saw it.
      $unset: { seenAt: 1, seenBy: 1 },
      $inc: { version: 1 },
    },
    { new: true },
  ).lean();
  if (!saved) return fail(409, CHANGED_ELSEWHERE);
  if (complete && saved.hasCritical) await notifyDoctors(saved, "A lab result needs your attention now. Not verified.", { alsoPrimary: true });
  await log(req, saved, "update", complete ? "Finished the results of" : "Saved results of");
  ok(res, await view(req, saved));
});

export const verifyOrder = handle(async (req, res) => {
  const order = await loadOrder(req);
  const version = versionOf(req.body.version);
  if (order.status === "verified") fail(409, "This report is already verified.");
  if (order.status !== "resulted") fail(409, "Finish the results before verifying.");
  const saved = await LabOrder.findOneAndUpdate(
    { _id: order._id, org: req.orgId, version, status: "resulted" },
    { $set: { status: "verified", verifiedAt: new Date(), verifiedBy: byUser(req) }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!saved) return fail(409, CHANGED_ELSEWHERE);
  await notifyDoctors(saved, "A lab report is ready.");
  await log(req, saved, "verify", "Verified lab report");
  ok(res, await view(req, saved));
});

export const reviseOrder = handle(async (req, res) => {
  const order = await loadOrder(req);
  const version = versionOf(req.body.version);
  const reason = reasonText(req.body.reason, "Enter the reason for the revision.");
  if (order.status !== "verified") fail(409, "Only a verified report can be revised.");
  const values = applyResults(order, asList(req.body.results, 1000, "Results").map(asObject), true);
  const now = new Date();
  const before = { comment: order.comment, verifiedBy: order.verifiedBy, verifiedAt: order.verifiedAt, tests: order.tests.map((t) => ({ test: t.test, name: t.name, results: t.results })) };
  const saved = await LabOrder.findOneAndUpdate(
    { _id: order._id, org: req.orgId, version, status: "verified" },
    {
      $set: { ...values, ...("comment" in req.body ? { comment: text(req.body.comment, 1000) } : {}), verifiedAt: now, verifiedBy: byUser(req) },
      $unset: { seenAt: 1, seenBy: 1 },
      $push: { revisions: { reason, by: byUser(req), at: now, before } },
      $inc: { version: 1 },
    },
    { new: true },
  ).lean();
  if (!saved) return fail(409, CHANGED_ELSEWHERE);
  await notifyDoctors(saved, "A lab report was revised. Please read it again.", { alsoPrimary: true });
  await log(req, saved, "revise", "Revised lab report");
  ok(res, await view(req, saved));
});

export const cancelOrder = handle(async (req, res) => {
  const order = await loadOrder(req);
  const reason = reasonText(req.body.reason);
  const doctor = await linkedDoctor(req);
  if (doctor && !order.doctor?.equals(doctor)) fail(403, "You can cancel only your own orders.");
  const saved = await LabOrder.findOneAndUpdate({ _id: order._id, org: req.orgId, status: "ordered" }, { $set: { status: "cancelled", cancelReason: reason }, $inc: { version: 1 } }, { new: true }).lean();
  if (!saved && order.status !== "cancelled") return fail(409, "The sample is already collected, so this order cannot be cancelled.");
  await cancelTestCharges(order);
  if (saved) await log(req, saved, "cancel", "Cancelled lab order");
  ok(res, await view(req, saved ?? order));
});

export const markSeen = handle(async (req, res) => {
  const order = await loadOrder(req);
  const doctor = await linkedDoctor(req);
  if (!doctor || !order.doctor?.equals(doctor)) fail(403, "Only the doctor who ordered this can mark it as seen.");
  if (!["resulted", "verified"].includes(order.status)) fail(409, "The results are not ready yet.");
  const saved = await LabOrder.findOneAndUpdate(
    { _id: order._id, org: req.orgId, version: order.version, seenAt: { $exists: false } },
    { $set: { seenAt: new Date(), seenBy: byUser(req) } },
    { new: true },
  ).lean();
  if (!saved && !order.seenAt) return fail(409, "The report was changed just now. Read it again.");
  if (saved) await log(req, saved, "update", "Marked as seen lab order");
  ok(res, await view(req, saved ?? order));
});

export const printOrder = handle(async (req, res) => {
  const order = await loadOrder(req);
  if (order.status !== "verified") fail(409, "This report is not verified yet.");
  const [row, settings] = await Promise.all([view(req, order), hospitalSettings(req.orgId), logAccess(req, order.patient, "print")]);
  ok(res, { order: row, settings });
});
