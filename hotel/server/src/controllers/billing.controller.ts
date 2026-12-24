import { Types, type FilterQuery } from "mongoose";
import type { Request } from "express";
import { INVOICE_KINDS, MANUAL_CHARGE_KINDS, PAYMENT_KINDS, PAYMENT_METHODS } from "../config/enums";
import { can } from "../middleware/auth";
import Charge from "../models/charge.model";
import Folio from "../models/folio.model";
import Invoice, { type IInvoice } from "../models/invoice.model";
import Org from "../models/org.model";
import Payment, { type IPayment } from "../models/payment.model";
import Reservation from "../models/reservation.model";
import Stay from "../models/stay.model";
import { businessDate } from "../services/day.service";
import {
  clearPayment, createFolio, creditNote, dayFilter, discountFolio, folioView, INVOICE_ROW_FIELDS, invoicePhone, issueInvoice, moveItems, parseBillTo,
  paymentViews, postCharge, recordPayment, splitCharge, updateFolio, voidCharge, voidPayment,
} from "../services/folio.service";
import { searchStays, stayInfo } from "../services/lookup.service";
import { sendMessage } from "../services/notify.service";
import { hotelSettings } from "../services/settings.service";
import { fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { withLock } from "../utils/lock";
import { logActivity } from "../utils/log";
import { rupees } from "../utils/money";

const MAX_FOLIOS = 4;
const reasonFrom = (req: Request) => text(req.body.reason, 200) || fail(422, "Write a short reason.");
const idList = (value: unknown, label: string): Types.ObjectId[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 300) return fail(400, `${label} are not valid`);
  return [...new Set(value.map((id) => String(objectId(id, label))))].map((id) => new Types.ObjectId(id));
};
const logFolio = (req: Request, folio: unknown, action: string, summary: string) => logActivity(req, { action, entity: "folio", entityId: folio, summary });

// ── Bills ───────────────────────────────────────────────

export const getFolio = handle(async (req, res) => ok(res, await folioView(req.orgId, objectId(req.params.id, "Bill"))));

export const addFolio = handle(async (req, res) => {
  const org = req.orgId;
  const label = text(req.body.label, 60) || fail(422, "Name this bill, for example Company.");
  const billTo = parseBillTo(req.body.billTo);
  const folio = await withLock(Stay, org, objectId(req.params.id, "Stay"), async (stay) => {
    if (stay.status !== "booked" && stay.status !== "in_house") fail(409, "A bill can be added only before check-out.");
    if ((await Folio.countDocuments({ org, stay: stay._id })) >= MAX_FOLIOS) fail(409, `A stay can have up to ${MAX_FOLIOS} bills.`);
    return createFolio(org, { reservation: stay.reservation, stay: stay._id, type: "split", label, billTo });
  });
  await logFolio(req, folio._id, "create", `Added the bill "${label}"`);
  ok(res, await folioView(org, folio._id), 201);
});

export const editFolio = handle(async (req, res) => {
  const id = objectId(req.params.id, "Bill");
  const changes = {
    ...("label" in req.body ? { label: text(req.body.label, 60) || fail(422, "Name this bill, for example Company.") } : {}),
    ...("billTo" in req.body ? { billTo: parseBillTo(req.body.billTo) } : {}),
  };
  if (Object.keys(changes).length) {
    await updateFolio(req.orgId, id, changes);
    await logFolio(req, id, "update", "Changed the bill details");
  }
  ok(res, await folioView(req.orgId, id));
});

export const addCharge = handle(async (req, res) => {
  const org = req.orgId;
  const id = objectId(req.params.id, "Bill");
  const clientKey = text(req.body.clientKey, 80) || fail(400, "Refresh the page and try again.");
  const kind = oneOf(req.body.kind, MANUAL_CHARGE_KINDS, "Charge type");
  const description = text(req.body.description, 160) || fail(422, "Write what this charge is for.");
  const qty = Number(req.body.qty ?? 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) fail(422, "Quantity must be from 1 to 999.");
  const unitPaise = paise(req.body.unitPaise, "Price", { min: 1, max: 100_000_00 * 100 });
  const folio = await Folio.findOne({ org, _id: id }).select("stay").lean();
  if (!folio) return fail(404, "This bill was not found.");
  const [stays, date] = await Promise.all([stayInfo(org, [folio.stay]), businessDate(org)]);
  const charge = await postCharge(
    org,
    id,
    { stay: folio.stay ?? undefined, roomNumber: stays.get(String(folio.stay))?.roomNumber ?? "", businessDate: date, kind, taxCode: "service", description, qty, unitPaise, uniqueKey: `manual:${clientKey}` },
    req.user._id,
  );
  await logFolio(req, id, "create", `Added ${description}, ${rupees(charge.totalPaise)} with tax`);
  ok(res, await folioView(org, id), 201);
});

export const removeCharge = handle(async (req, res) => {
  const id = objectId(req.params.id, "Charge");
  const reason = reasonFrom(req);
  await voidCharge(req.orgId, id, reason, req.user._id);
  const charge = await Charge.findOne({ org: req.orgId, _id: id }).select("folio description totalPaise").lean();
  if (!charge) return fail(404, "This charge was not found.");
  await logFolio(req, charge.folio, "void", `Voided ${charge.description}, ${rupees(charge.totalPaise)}: ${reason}`);
  ok(res, await folioView(req.orgId, charge.folio));
});

export const move = handle(async (req, res) => {
  const from = objectId(req.params.id, "Bill");
  const to = objectId(req.body.to, "Bill");
  const charges = idList(req.body.chargeIds, "Charges");
  const payments = idList(req.body.paymentIds, "Payments");
  if (!charges.length && !payments.length) fail(422, "Choose what to move.");
  await moveItems(req.orgId, from, to, charges, payments);
  await logFolio(req, from, "update", `Moved ${charges.length} charges and ${payments.length} payments to another bill`);
  ok(res, await folioView(req.orgId, from));
});

export const split = handle(async (req, res) => {
  const amountPaise = paise(req.body.amountPaise, "Amount", { min: 1 });
  const from = await splitCharge(req.orgId, objectId(req.params.id, "Charge"), amountPaise, objectId(req.body.to, "Bill"), req.user._id);
  await logFolio(req, from, "update", `Moved ${rupees(amountPaise)} before tax of a charge to another bill`);
  ok(res, await folioView(req.orgId, from));
});

export const discount = handle(async (req, res) => {
  const id = objectId(req.params.id, "Bill");
  const kind = oneOf(req.body.kind, ["percent", "amount"] as const, "Discount type");
  const scope = oneOf(req.body.scope, ["room", "all"] as const, "Discount scope");
  const value = paise(req.body.value, "Discount");
  const reason = value ? reasonFrom(req) : text(req.body.reason, 200);
  const maxBps = can(req.user, "discounts", "update") ? null : (await hotelSettings(req.orgId)).deskDiscountMaxBps;
  await discountFolio(req.orgId, id, { kind, value, scope }, maxBps);
  await logFolio(req, id, "update", value ? `Gave a discount of ${kind === "percent" ? `${value / 100}%` : rupees(value)}: ${reason}` : "Removed the discount");
  ok(res, await folioView(req.orgId, id));
});

// ── Payments ────────────────────────────────────────────

export const listPayments = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const { from, to, method, kind, uncleared, search } = req.query;
  const filter: FilterQuery<IPayment> = { org };
  const dates = dayFilter(from, to);
  if (dates) filter.businessDate = dates;
  if (method) filter.method = oneOf(method, PAYMENT_METHODS, "Payment method");
  if (kind) filter.kind = oneOf(kind, PAYMENT_KINDS, "Payment type");
  if (uncleared === "true" || uncleared === "1") Object.assign(filter, { method: "credit", clearedAt: null, status: "recorded" });
  if (text(search)) {
    const q = rx(search);
    const [stays, bookings] = await Promise.all([searchStays(org, q), Reservation.find({ org, number: q }).select("_id").limit(200).lean()]);
    filter.$or = [{ number: q }, { reference: q }, { dueFrom: q }, { stay: { $in: stays } }, { reservation: { $in: bookings.map((b) => b._id) } }];
  }
  const [rows, total] = await Promise.all([Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Payment.countDocuments(filter)]);
  list(res, await paymentViews(org, rows), total, req);
});

export const addPayment = handle(async (req, res) => {
  const id = objectId(req.params.id, "Bill");
  const kind = oneOf(req.body.kind, PAYMENT_KINDS, "Payment type");
  if (kind === "refund" && !can(req.user, "payments", "update")) fail(403, "Your role cannot return money. Ask a manager.");
  const payment = await recordPayment(
    req.orgId,
    id,
    {
      clientKey: text(req.body.clientKey, 80),
      kind,
      method: oneOf(req.body.method, PAYMENT_METHODS, "Payment method"),
      amountPaise: paise(req.body.amountPaise, "Amount", { min: 1 }),
      reference: text(req.body.reference, 80),
      dueFrom: text(req.body.dueFrom, 120),
    },
    req.user._id,
  );
  await logFolio(req, payment.folio, "create", `${payment.kind === "refund" ? "Returned" : payment.method === "credit" ? "Put on pay later" : "Received"} ${rupees(payment.amountPaise)}, ${payment.number}`);
  ok(res, await folioView(req.orgId, payment.folio), 201);
});

const paymentView = async (req: Request, payment: Awaited<ReturnType<typeof voidPayment>>) => (await paymentViews(req.orgId, [payment.toObject()]))[0];

export const removePayment = handle(async (req, res) => {
  const reason = reasonFrom(req);
  const payment = await voidPayment(req.orgId, objectId(req.params.id, "Payment"), reason, req.user._id);
  await logFolio(req, payment.folio, "void", `Voided payment ${payment.number}, ${rupees(payment.amountPaise)}: ${reason}`);
  ok(res, await paymentView(req, payment));
});

export const clearCredit = handle(async (req, res) => {
  const payment = await clearPayment(req.orgId, objectId(req.params.id, "Payment"), { method: req.body.method, reference: req.body.reference }, req.user._id);
  await logFolio(req, payment.folio, "update", `Received the pay later amount ${rupees(payment.amountPaise)}, ${payment.number}`);
  ok(res, await paymentView(req, payment));
});

// ── Invoices ────────────────────────────────────────────

const invoiceView = ({ org: _org, live: _live, issuedBy: _by, against: _against, updatedAt: _at, ...invoice }: IInvoice & { _id: Types.ObjectId }) => invoice;

export const makeInvoice = handle(async (req, res) => {
  const id = objectId(req.params.id, "Bill");
  const view = await folioView(req.orgId, id);
  if (!view.invoice) {
    if (!view.charges.some((c) => c.status === "posted")) fail(422, "There are no charges on this bill yet.");
    // Closing now would leave the coming nights without a bill.
    if (view.upcoming.nights) fail(409, "Nights are still to be charged to this bill. Finish check-out first.");
  }
  const invoice = (await issueInvoice(req.orgId, id, req.user._id)) ?? fail(422, "There are no charges on this bill yet.");
  await logFolio(req, id, "create", `Issued invoice ${invoice.number}, ${rupees(invoice.totalPaise)}`);
  ok(res, invoiceView(invoice.toObject()), 201);
});

export const listInvoices = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { from, to, kind, search } = req.query;
  const filter: FilterQuery<IInvoice> = { org: req.orgId };
  const dates = dayFilter(from, to);
  if (dates) filter.date = dates;
  if (kind) filter.kind = oneOf(kind, INVOICE_KINDS, "Invoice type");
  if (text(search)) {
    const q = rx(search);
    filter.$or = [{ number: q }, { guestName: q }, { roomNumber: q }, { gstin: q }, { "billTo.company": q }];
  }
  const [rows, total] = await Promise.all([Invoice.find(filter).select(INVOICE_ROW_FIELDS).sort({ issuedAt: -1 }).skip(skip).limit(limit).lean(), Invoice.countDocuments(filter)]);
  list(res, rows, total, req);
});

export const getInvoice = handle(async (req, res) => {
  const invoice = await Invoice.findOne({ org: req.orgId, _id: objectId(req.params.id, "Invoice") }).lean();
  ok(res, invoiceView(invoice ?? fail(404, "This invoice was not found.")));
});

export const cancelInvoice = handle(async (req, res) => {
  const reason = reasonFrom(req);
  const note = await creditNote(req.orgId, objectId(req.params.id, "Invoice"), reason, req.user._id);
  await logFolio(req, note.folio, "create", `Issued credit note ${note.number} against ${note.againstNumber}: ${reason}`);
  ok(res, invoiceView(note.toObject()), 201);
});

export const sendInvoice = handle(async (req, res) => {
  const org = req.orgId;
  const invoice = await Invoice.findOne({ org, _id: objectId(req.params.id, "Invoice") }).select("number totalPaise folio").lean();
  if (!invoice) return fail(404, "This invoice was not found.");
  const [phone, hotel] = await Promise.all([invoicePhone(org, invoice.folio), Org.findById(org).select("name").lean()]);
  if (!phone) fail(422, "Add a phone number for this guest first.");
  await sendMessage({ org, to: phone, channel: "whatsapp", template: "invoice", body: `Your invoice ${invoice.number} from ${hotel?.name ?? "the hotel"} is for ${rupees(invoice.totalPaise)}. Thank you for staying with us.` });
  await logFolio(req, invoice.folio, "update", `Sent invoice ${invoice.number} on WhatsApp`);
  ok(res, {});
});
