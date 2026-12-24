import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { BILL_KINDS, CHARGE_STATUSES, PAY_STATES, PAYMENT_KINDS, PAYMENT_MODES, PAYMENT_STATUSES } from "../config/lists";
import { can } from "../middleware/auth";
import Admission from "../models/admission.model";
import Bill, { type IBill } from "../models/bill.model";
import Charge, { type ICharge } from "../models/charge.model";
import Doctor from "../models/doctor.model";
import Patient from "../models/patient.model";
import Payment, { type IPayment } from "../models/payment.model";
import Service from "../models/service.model";
import { admissionRows } from "../services/admission.service";
import { billRows, billView, cancelBill, chargeItem, checkDiscount, creditBill, insertBill, makeFinalBill, PAY_STATE_FILTERS, type BillItem } from "../services/bill.service";
import { addCharge, chargeView, openAdmission, runningBill, taxOn } from "../services/charge.service";
import { payWithBill, readInlinePayment, readPayment, recordPayment } from "../services/payment.service";
import { paymentViews } from "../services/payment.view";
import { assertPatientAccess } from "../services/scope.service";
import { hospitalSettings } from "../services/settings.service";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { asList, byUser, rangeOf, requestKeyOf, whole, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { rupees, sum } from "../utils/money";
import { hasDates, keyId, reasonText, rows } from "../utils/requests";
import { dayRange, today } from "../utils/time";

const NOT_FOUND = "This record was not found.";

/* ---------- Charges ---------- */

export const listCharges = handle(async (req, res) => {
  const { query, orgId: org } = req;
  const filter: FilterQuery<ICharge> = { org };
  if (query.status) filter.status = oneOf(query.status, CHARGE_STATUSES, "Status");
  if (query.patient) filter.patient = objectId(query.patient, "Patient");
  if (query.admission) filter.admission = objectId(query.admission, "Admission");
  if (!filter.patient && !filter.admission) fail(400, "Choose a patient.");
  const patient = filter.patient ?? (await Admission.findOne({ _id: filter.admission, org }).select("patient").lean())?.patient;
  if (!patient) return fail(404, NOT_FOUND);
  await assertPatientAccess(req, patient);
  const items = await Charge.find(filter).sort({ date: -1, createdAt: -1 }).limit(500).lean();
  ok(res, items.map(chargeView));
});

export const createCharge = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const repeat = await Charge.findOne({ org, requestKey }).lean();
  if (repeat) return ok(res, chargeView(repeat));
  const patient = await assertPatientAccess(req, body.patient);
  const service = await Service.findOne({ _id: objectId(body.service, "Service"), org, active: true }).lean();
  if (!service) return fail(400, "Choose a service from the list.");
  const admission = body.admission ? await openAdmission(org, objectId(body.admission, "Admission")) : null;
  if (admission && !admission.patient.equals(patient._id)) fail(400, "This admission does not belong to the patient.");
  const doctor = body.doctor ? await Doctor.findOne({ _id: objectId(body.doctor, "Doctor"), org }).select("_id").lean() : null;
  if (body.doctor && !doctor) fail(400, "Choose a doctor.");
  const date = body.date ? calendarDay(body.date) : today();
  if (date > today() || (admission && date < today(admission.admittedAt))) fail(400, "Choose a date during this visit, not in the future.");
  const charge = await addCharge({
    org,
    patient: patient._id,
    admission: admission?._id,
    service: service._id,
    doctor: doctor?._id ?? admission?.doctor,
    name: service.name,
    quantity: whole(body.qty, "Quantity", 1, 999),
    unitPaise: service.pricePaise,
    taxRate: service.taxRate,
    date,
    source: "service",
    sourceId: requestKey,
    requestKey,
    by: byUser(req),
  });
  await logActivity(req, { action: "create", entity: "charge", entityId: charge._id, summary: `Added charge ${service.code} for ${patient.uhid}` });
  ok(res, chargeView(charge), 201);
});

export const cancelServiceCharge = handle(async (req, res) => {
  const { orgId: org } = req;
  const reason = reasonText(req.body.reason);
  const _id = objectId(req.params.id);
  const charge = await Charge.findOneAndUpdate({ _id, org, status: "open", kind: "service" }, { status: "cancelled", cancelReason: reason }, { new: true }).lean();
  if (!charge) {
    const found = await Charge.findOne({ _id, org }).lean();
    if (!found) return fail(404, NOT_FOUND);
    if (found.kind !== "service") fail(409, "Only service charges can be cancelled here. Cancel the visit, lab order or sale instead.");
    return fail(409, found.status === "billed" ? "This charge is already billed. Credit the bill instead." : "This charge is already cancelled.");
  }
  await logActivity(req, { action: "cancel", entity: "charge", entityId: _id, summary: "Cancelled a charge", after: { reason } });
  ok(res, chargeView(charge));
});

/* ---------- Bills ---------- */

export const listBills = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { query } = req;
  const filter: FilterQuery<IBill> = { org: req.orgId };
  if (query.kind) filter.kind = oneOf(query.kind, BILL_KINDS, "Kind");
  if (query.state) Object.assign(filter, PAY_STATE_FILTERS[oneOf(query.state, PAY_STATES, "State")]);
  if (query.patient) filter.patient = objectId(query.patient, "Patient");
  if (query.q) filter.$or = [{ billNo: rx(query.q) }, { customerName: rx(query.q) }];
  // Old dues must stay visible, so today is only the default for the plain list.
  if (hasDates(req) || (!query.state && !query.q && !query.patient)) {
    const { from, to } = rangeOf(req);
    filter.date = { $gte: from, $lte: to };
  }
  const [items, total] = await Promise.all([Bill.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Bill.countDocuments(filter)]);
  list(res, await billRows(req, items), total, req);
});

export const getBill = handle(async (req, res) => ok(res, await billView(req, objectId(req.params.id))));

export const printBill = handle(async (req, res) => {
  const [bill, settings] = await Promise.all([billView(req, objectId(req.params.id)), hospitalSettings(req.orgId)]);
  ok(res, { bill, settings });
});

function readDiscount(req: Request) {
  return { discountPaise: req.body.discountPaise ? paise(req.body.discountPaise, "Discount") : 0, discountReason: text(req.body.discountReason, 200) };
}

/** Turns chosen services into bill lines at today's price. */
async function serviceItems(org: Types.ObjectId, value: unknown): Promise<BillItem[]> {
  const input = (asList(value, 50, "Services") as Body[]).map((s) => ({ service: objectId(s?.service, "Service"), qty: whole(s?.qty, "Quantity", 1, 999) }));
  if (!input.length) return [];
  const [services, taxed] = await Promise.all([Service.find({ org, active: true, _id: { $in: input.map((i) => i.service) } }).lean(), taxOn(org)]);
  const byId = new Map(services.map((s) => [String(s._id), s]));
  return input.map(({ service, qty }) => {
    const row = byId.get(String(service)) ?? fail(400, "Choose a service from the list.");
    const taxRate = taxed ? row.taxRate : 0;
    const taxablePaise = row.pricePaise * qty;
    return { kind: row.group === "consultation" ? "consultation" : "service", name: row.name, qty, unitPaise: row.pricePaise, taxablePaise, taxRate, taxPaise: Math.round((taxablePaise * taxRate) / 100) };
  });
}

export const createBill = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const by = byUser(req);
  const payment = readInlinePayment(req);
  // The id comes from the request, so two copies of it claim the same charges and make one bill.
  const billId = keyId(org, `bill:${requestKey}`);
  const repeat = await Bill.findOne({ _id: billId, org }).lean();
  if (repeat) {
    if (repeat.status === "issued") await payWithBill(repeat, payment, requestKey, by);
    return ok(res, await billView(req, billId));
  }

  const patient = await Patient.findOne({ _id: objectId(body.patient, "Patient"), org }).select("name uhid").lean();
  if (!patient) return fail(404, NOT_FOUND);
  const ids = [...new Set(asList(body.charges, 200, "Charges").map((id) => String(objectId(id, "Charge"))))];
  const free = { org, _id: { $in: ids }, patient: patient._id, admission: { $exists: false }, $or: [{ status: "open" as const }, { status: "billed" as const, bill: billId }] };
  const [charges, services, settings] = await Promise.all([Charge.find(free).sort({ date: 1, createdAt: 1 }).lean(), serviceItems(org, body.services), hospitalSettings(org)]);
  const taken = "Some charges were already billed. Refresh the patient.";
  if (charges.length < ids.length) fail(409, taken);
  const items = [...charges.map(chargeItem), ...services];
  if (!items.length) fail(400, "Choose at least one charge or service.");
  const { discountPaise, discountReason } = readDiscount(req);
  checkDiscount(req, discountPaise, sum(items, (i) => i.taxablePaise), settings.maxDiscountPct, discountReason);

  if (ids.length) {
    const claimed = await Charge.updateMany(free, { status: "billed", bill: billId });
    if (claimed.matchedCount < ids.length) {
      // Released only while no copy of this request has made the bill.
      if (!(await Bill.exists({ _id: billId, org }))) await Charge.updateMany({ org, bill: billId, status: "billed" }, { $set: { status: "open" }, $unset: { bill: 1 } });
      return fail(409, taken);
    }
  }
  const bill = await insertBill(
    {
      _id: billId,
      org,
      kind: charges.length && !services.length && charges.every((c) => c.kind === "lab") ? "lab" : "opd",
      patient: patient._id,
      customerName: patient.name,
      appointment: charges.find((c) => c.appointment)?.appointment,
      doctor: charges.find((c) => c.doctor)?.doctor,
      requestKey,
      discountReason: discountPaise ? discountReason : "",
      by,
    },
    items,
    discountPaise,
  );
  await payWithBill(bill, payment, requestKey, by);
  await logActivity(req, { action: "create", entity: "bill", entityId: billId, summary: `Made bill ${bill.billNo} of ${rupees(bill.totalPaise)} for ${patient.uhid}` });
  ok(res, await billView(req, billId), 201);
});

export const getRunningBill = handle(async (req, res) => {
  if (!can(req.user, "bills", "read") && !can(req.user, "admissions", "create")) fail(403, "You do not have access to this");
  const admission = await Admission.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean();
  if (!admission) return fail(404, NOT_FOUND);
  await assertPatientAccess(req, admission.patient);
  const [[row], bill] = await Promise.all([admissionRows(req, [admission]), runningBill(req.orgId, admission._id)]);
  ok(res, { admission: row, ...bill });
});

export const createFinalBill = handle(async (req, res) => {
  if (!can(req.user, "bills", "update")) fail(403, "You do not have access to this");
  const requestKey = requestKeyOf(req.body.requestKey);
  const { maxDiscountPct } = await hospitalSettings(req.orgId);
  const billId = await makeFinalBill(req, objectId(req.params.id), { requestKey, ...readDiscount(req), maxDiscountPct, by: byUser(req) });
  const bill = await billView(req, billId);
  await logActivity(req, { action: "create", entity: "bill", entityId: billId, summary: `Made final bill ${bill.billNo} of ${rupees(bill.totalPaise)}` });
  ok(res, bill, 201);
});

export const createCredit = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  const lines = rows(req.body.lines, "line", 200).map((l) => ({ line: objectId(l.line, "Line"), qty: whole(l.qty, "Quantity", 1, 100_000) }));
  const reason = reasonText(req.body.reason);
  const requestKey = requestKeyOf(req.body.requestKey);
  const found = await Bill.findOne({ _id, org: req.orgId }).select("kind").lean();
  if (!found) return fail(404, NOT_FOUND);
  if (found.kind === "pharmacy") fail(409, "Use a sale return for pharmacy bills.");
  if (found.kind === "ipd") fail(409, "A final bill cannot be credited by line. Cancel it and make it again.");
  const bill = await creditBill(req.orgId, _id, { lines, reason, requestKey, by: byUser(req) });
  await logActivity(req, { action: "credit", entity: "bill", entityId: _id, summary: `Credited bill ${bill.billNo}`, after: { reason, creditedPaise: bill.creditedPaise } });
  ok(res, await billView(req, _id));
});

export const cancelBillById = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  const reason = reasonText(req.body.reason);
  const bill = await cancelBill(req.orgId, _id, reason, byUser(req));
  await logActivity(req, { action: "cancel", entity: "bill", entityId: _id, summary: `Cancelled bill ${bill.billNo}`, after: { reason } });
  ok(res, await billView(req, _id));
});

/* ---------- Payments ---------- */

export const listPayments = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { query } = req;
  const filter: FilterQuery<IPayment> = { org: req.orgId };
  if (query.kind) filter.kind = oneOf(query.kind, PAYMENT_KINDS, "Kind");
  if (query.mode) filter.mode = oneOf(query.mode, PAYMENT_MODES, "Mode");
  if (query.status) filter.status = oneOf(query.status, PAYMENT_STATUSES, "Status");
  if (query.user) filter["by._id"] = objectId(query.user, "User");
  // Payments that never finished must stay visible after their day is over.
  if (hasDates(req) || filter.status !== "pending") {
    const { from, to } = rangeOf(req);
    filter.at = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  }
  const [items, total] = await Promise.all([Payment.find(filter).sort({ at: -1 }).skip(skip).limit(limit).lean(), Payment.countDocuments(filter)]);
  list(res, await paymentViews(req.orgId, items), total, req);
});

export const printPayment = handle(async (req, res) => {
  const payment = await Payment.findOne({ _id: objectId(req.params.id), org: req.orgId, status: "posted" }).lean();
  if (!payment) return fail(404, NOT_FOUND);
  const [[row], settings] = await Promise.all([paymentViews(req.orgId, [payment]), hospitalSettings(req.orgId)]);
  ok(res, { payment: row, settings });
});

/** The bill or admission the money belongs to. */
async function readTarget(req: Request) {
  const { body, orgId: org } = req;
  if (Boolean(body.bill) === Boolean(body.admission)) fail(400, "Choose a bill or an admission.");
  if (body.bill) {
    const bill = await Bill.findOne({ _id: objectId(body.bill, "Bill"), org }).select("patient customerName").lean();
    if (!bill) return fail(404, NOT_FOUND);
    return { bill: bill._id, patient: bill.patient, patientName: bill.customerName };
  }
  const admission = await Admission.findOne({ _id: objectId(body.admission, "Admission"), org }).select("patient").lean();
  if (!admission) return fail(404, NOT_FOUND);
  const patient = await Patient.findOne({ _id: admission.patient, org }).select("name").lean();
  return { admission: admission._id, patient: admission.patient, patientName: patient?.name ?? "" };
}

export const createPayment = handle(async (req, res) => {
  const target = await readTarget(req);
  const payment = await recordPayment({ ...readPayment(req.body), ...target, org: req.orgId, kind: target.admission ? "deposit" : "payment", requestKey: requestKeyOf(req.body.requestKey), by: byUser(req) });
  await logActivity(req, { action: "create", entity: "payment", entityId: payment._id, summary: `Received ${rupees(payment.amountPaise)} by ${payment.mode}, receipt ${payment.receiptNo}` });
  ok(res, (await paymentViews(req.orgId, [payment]))[0], 201);
});

export const createRefund = handle(async (req, res) => {
  const target = await readTarget(req);
  const reason = reasonText(req.body.reason);
  const payment = await recordPayment({ ...readPayment(req.body), ...target, reason, org: req.orgId, kind: "refund", requestKey: requestKeyOf(req.body.requestKey), by: byUser(req) });
  await logActivity(req, { action: "refund", entity: "payment", entityId: payment._id, summary: `Refunded ${rupees(payment.amountPaise)} by ${payment.mode}, receipt ${payment.receiptNo}`, after: { reason } });
  ok(res, (await paymentViews(req.orgId, [payment]))[0], 201);
});
