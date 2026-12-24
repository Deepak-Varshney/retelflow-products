import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { DRUG_SCHEDULES, MEDICINE_FORMS, STOCK_FILTERS, TAX_RATES, type TaxRate } from "../config/lists";
import Batch from "../models/batch.model";
import Consultation from "../models/consultation.model";
import Doctor from "../models/doctor.model";
import Medicine, { type IMedicine } from "../models/medicine.model";
import Org from "../models/org.model";
import Patient from "../models/patient.model";
import Purchase, { type IPurchase } from "../models/purchase.model";
import Sale, { type ISale } from "../models/sale.model";
import StockMove from "../models/stockMove.model";
import Supplier, { type ISupplier } from "../models/supplier.model";
import { checkDiscount } from "../services/bill.service";
import { openAdmission } from "../services/charge.service";
import { prescriptionsToDispense } from "../services/dispense.service";
import { payWithBill, readInlinePayment } from "../services/payment.service";
import { allocate, finishSale, returnSale, saleTaxed, saleTotal, saleViews, type Wanted } from "../services/sale.service";
import { hospitalSettings } from "../services/settings.service";
import { adjustBatch, batchView, medicineView, medicineViews, postPurchase, stockFilter, stockOf } from "../services/stock.service";
import Bill from "../models/bill.model";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, paise, phoneNumber, rx, text } from "../utils/http";
import { byUser, isDuplicate, rangeOf, requestKeyOf, required, textList, whole, type Body } from "../utils/input";
import { logActivity } from "../utils/log";
import { documentNo, sum } from "../utils/money";
import { hasDates, reasonText, rows } from "../utils/requests";
import { dayRange, today } from "../utils/time";

const NOT_FOUND = "This record was not found.";

function taxRate(value: unknown): TaxRate {
  const rate = Number(value);
  if (text(value) === "" || !TAX_RATES.includes(rate as TaxRate)) fail(400, "Choose a tax rate from the list.");
  return rate as TaxRate;
}

const flag = (value: unknown) => value === true || value === "true";

/** Reads only the fields that were sent; `needed` ones are always read, so a missing one gives its message. */
function readFields<T>(fields: { [K in keyof T]?: (value: unknown) => T[K] }, body: Body, needed: string[]): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key]) => key in body || needed.includes(key))
      .map(([key, read]) => [key, (read as (v: unknown) => unknown)(body[key])]),
  ) as Partial<T>;
}

/* ---------- Medicines ---------- */

const MEDICINE_FIELDS: { [K in keyof IMedicine]?: (value: unknown) => IMedicine[K] } = {
  name: (v) => required(v, "Enter a name.", 120),
  generic: (v) => text(v, 200),
  strength: (v) => text(v, 40),
  form: (v) => oneOf(v, MEDICINE_FORMS, "Form"),
  manufacturer: (v) => text(v, 120),
  hsn: (v) => text(v, 12),
  schedule: (v) => oneOf(v, DRUG_SCHEDULES, "Schedule"),
  taxRate,
  unit: (v) => text(v, 20) || "unit",
  unitsPerPack: (v) => whole(v, "Units per pack", 1, 10_000),
  reorderUnits: (v) => whole(v, "Reorder level", 0, 10_000_000),
  rack: (v) => text(v, 30),
  allergyGroups: (v) => textList(v, 20, 60, "Allergy groups"),
  active: flag,
};

const sameMedicine = (err: unknown): Promise<never> => (isDuplicate(err) ? fail(409, "This medicine is already on the list.") : Promise.reject(err));

export const listMedicines = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { orgId: org, query } = req;
  const filter: FilterQuery<IMedicine> = { org };
  if (query.active) filter.active = query.active === "true";
  if (query.q) filter.$or = [{ name: rx(query.q) }, { generic: rx(query.q) }];
  if (query.filter) Object.assign(filter, await stockFilter(org, oneOf(query.filter, STOCK_FILTERS, "Filter"), (await hospitalSettings(org)).expiryAlertDays));
  const [items, total] = await Promise.all([Medicine.find(filter).sort({ name: 1, strength: 1, _id: 1 }).skip(skip).limit(limit).lean(), Medicine.countDocuments(filter)]);
  list(res, await medicineViews(org, items), total, req);
});

export const searchMedicines = handle(async (req, res) => {
  if (text(req.query.q).length < 2) return ok(res, []);
  const q = rx(req.query.q);
  const items = await Medicine.find({ org: req.orgId, active: true, $or: [{ name: q }, { generic: q }] })
    .sort({ name: 1, strength: 1 })
    .limit(20)
    .lean();
  const stock = await stockOf(req.orgId, items.map((m) => m._id));
  ok(res, items.map(({ _id, name, generic, strength, form }) => ({ _id, name, generic, strength, form, stockUnits: stock.get(String(_id))?.units ?? 0 })));
});

export const getMedicine = handle(async (req, res) => {
  const org = req.orgId;
  const medicine = await Medicine.findOne({ _id: objectId(req.params.id), org }).lean();
  if (!medicine) return fail(404, NOT_FOUND);
  const [[view], batches, moves] = await Promise.all([
    medicineViews(org, [medicine]),
    Batch.find({ org, medicine: medicine._id }).sort({ expiry: 1 }).limit(200).lean(),
    StockMove.find({ org, medicine: medicine._id }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  ok(res, {
    medicine: view,
    batches: batches.map(batchView),
    moves: moves.map((m) => ({ _id: m._id, kind: m.kind, batchNo: m.batchNo, units: m.units, reference: m.reference, reason: m.reason, by: m.by, at: m.createdAt })),
  });
});

export const createMedicine = handle(async (req, res) => {
  const values = readFields<IMedicine>(MEDICINE_FIELDS, req.body, ["name", "form", "unitsPerPack"]);
  const medicine = await Medicine.create({ ...values, org: req.orgId }).catch(sameMedicine);
  await logActivity(req, { action: "create", entity: "medicine", entityId: medicine._id, summary: `Added medicine ${medicine.name}` });
  ok(res, medicineView(medicine.toObject()), 201);
});

export const updateMedicine = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const before = await Medicine.findOne({ _id, org }).lean();
  if (!before) return fail(404, NOT_FOUND);
  const values = readFields<IMedicine>(MEDICINE_FIELDS, req.body, []);
  if (values.unitsPerPack !== undefined && values.unitsPerPack !== before.unitsPerPack && (await Batch.exists({ org, medicine: _id })))
    fail(409, "Units per pack cannot change once stock has been received. Add a new medicine instead.");
  const medicine = await Medicine.findOneAndUpdate({ _id, org }, { $set: values }, { new: true, runValidators: true }).lean().catch(sameMedicine);
  if (!medicine) return fail(404, NOT_FOUND);
  await logActivity(req, { action: "update", entity: "medicine", entityId: _id, summary: `Changed medicine ${medicine.name}`, before: medicineView(before), after: medicineView(medicine) });
  ok(res, (await medicineViews(org, [medicine]))[0]);
});

export const adjustStock = handle(async (req, res) => {
  const kind = oneOf(req.body.kind, ["adjust", "expired"] as const, "Kind");
  const units = whole(req.body.units, "Units", -10_000_000, 10_000_000);
  if (!units) fail(400, "Enter how many units to add or remove.");
  if (kind === "expired" && units > 0) fail(400, "Expired stock can only be removed.");
  const reason = reasonText(req.body.reason);
  const batch = await adjustBatch(req, objectId(req.params.id, "Batch"), { units, kind, reason, requestKey: requestKeyOf(req.body.requestKey), by: byUser(req) });
  await logActivity(req, { action: "adjust", entity: "batch", entityId: batch._id, summary: `Changed the stock of batch ${batch.batchNo} by ${units} units`, after: { units, kind, reason } });
  ok(res, batchView(batch));
});

/* ---------- Suppliers ---------- */

const SUPPLIER_FIELDS: { [K in keyof ISupplier]?: (value: unknown) => ISupplier[K] } = {
  name: (v) => required(v, "Enter a name.", 120),
  phone: phoneNumber,
  gstin: (v) => text(v, 15).toUpperCase(),
  drugLicenceNo: (v) => text(v, 60),
  address: (v) => text(v, 300),
  active: flag,
};

const supplierView = ({ _id, name, phone, gstin, drugLicenceNo, address, active }: ISupplier) => ({ _id, name, phone, gstin, drugLicenceNo, address, active });

const sameSupplier = (err: unknown): Promise<never> => (isDuplicate(err) ? fail(409, "This supplier is already on the list.") : Promise.reject(err));

export const listSuppliers = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<ISupplier> = { org: req.orgId };
  if (req.query.active) filter.active = req.query.active === "true";
  if (req.query.q) filter.name = rx(req.query.q);
  const [items, total] = await Promise.all([Supplier.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(), Supplier.countDocuments(filter)]);
  list(res, items.map(supplierView), total, req);
});

export const createSupplier = handle(async (req, res) => {
  const supplier = await Supplier.create({ ...readFields<ISupplier>(SUPPLIER_FIELDS, req.body, ["name"]), org: req.orgId }).catch(sameSupplier);
  await logActivity(req, { action: "create", entity: "supplier", entityId: supplier._id, summary: `Added supplier ${supplier.name}` });
  ok(res, supplierView(supplier.toObject()), 201);
});

export const updateSupplier = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  const supplier = await Supplier.findOneAndUpdate({ _id, org: req.orgId }, { $set: readFields<ISupplier>(SUPPLIER_FIELDS, req.body, []) }, { new: true, runValidators: true }).lean().catch(sameSupplier);
  if (!supplier) return fail(404, NOT_FOUND);
  await logActivity(req, { action: "update", entity: "supplier", entityId: _id, summary: `Changed supplier ${supplier.name}` });
  ok(res, supplierView(supplier));
});

/* ---------- Purchases ---------- */

const purchaseView = (p: IPurchase) => ({
  _id: p._id,
  purchaseNo: p.purchaseNo,
  supplier: { _id: p.supplier, name: p.supplierName },
  invoiceNo: p.invoiceNo,
  invoiceOn: p.invoiceOn,
  lines: p.lines.map(({ _id: _line, medicine, name, ...line }) => ({ medicine: { _id: medicine, name }, ...line })),
  taxablePaise: p.taxablePaise,
  taxPaise: p.taxPaise,
  totalPaise: p.totalPaise,
  by: p.by,
  createdAt: p.createdAt,
});

export const listPurchases = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IPurchase> = { org: req.orgId };
  if (req.query.supplier) filter.supplier = objectId(req.query.supplier, "Supplier");
  if (hasDates(req)) {
    const { from, to } = rangeOf(req);
    filter.invoiceOn = { $gte: from, $lte: to };
  }
  const [items, total] = await Promise.all([Purchase.find(filter).sort({ invoiceOn: -1, _id: -1 }).skip(skip).limit(limit).lean(), Purchase.countDocuments(filter)]);
  list(res, items.map(purchaseView), total, req);
});

export const getPurchase = handle(async (req, res) => {
  const purchase = await Purchase.findOne({ _id: objectId(req.params.id), org: req.orgId }).lean();
  ok(res, purchaseView(purchase ?? fail(404, NOT_FOUND)));
});

/** Packs carry only a month, so the batch is good until its last day. */
function monthEnd(value: unknown): string {
  const raw = text(value, 10);
  const day = calendarDay(raw.length === 7 ? `${raw}-01` : raw, "Expiry");
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export const createPurchase = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const find = () => Purchase.findOne({ org, requestKey }).lean();
  const repeat = await find();
  if (repeat) {
    if (!repeat.posted) await postPurchase(repeat);
    return ok(res, purchaseView(repeat));
  }

  const input = rows(body.lines, "medicine", 200);
  const ids = [...new Set(input.map((l) => String(objectId(l.medicine, "Medicine"))))];
  const [supplier, medicines] = await Promise.all([Supplier.findOne({ _id: objectId(body.supplier, "Supplier"), org }).lean(), Medicine.find({ org, _id: { $in: ids } }).lean()]);
  if (!supplier) return fail(400, "Choose a supplier.");
  const byId = new Map(medicines.map((m) => [String(m._id), m]));
  const invoiceNo = required(body.invoiceNo, "Enter the invoice number.", 40).toUpperCase();
  const invoiceOn = calendarDay(body.invoiceOn, "Invoice date");
  if (invoiceOn > today()) fail(400, "The invoice date cannot be in the future.");

  const lines = input.map((l) => {
    const medicine = byId.get(String(objectId(l.medicine, "Medicine"))) ?? fail(400, "Choose a medicine from the list.");
    const expiry = monthEnd(l.expiry);
    if (expiry <= today()) fail(400, `${medicine.name}: the expiry must be in the future.`);
    const packs = whole(l.packs, `${medicine.name}: packs`, 0, 100_000);
    const freePacks = l.freePacks === undefined || l.freePacks === "" ? 0 : whole(l.freePacks, `${medicine.name}: free packs`, 0, 100_000);
    if (!packs && !freePacks) fail(400, `${medicine.name}: enter the packs received.`);
    const packCostPaise = paise(l.packCostPaise, `${medicine.name}: cost`);
    const packMrpPaise = paise(l.packMrpPaise, `${medicine.name}: MRP`, { min: 1 });
    if (packCostPaise > packMrpPaise) fail(400, `${medicine.name}: the cost is more than the MRP.`);
    const rate = l.taxRate === undefined ? medicine.taxRate : taxRate(l.taxRate);
    const taxable = packs * packCostPaise;
    const tax = Math.round((taxable * rate) / 100);
    return {
      medicine: medicine._id,
      name: [medicine.name, medicine.strength].filter(Boolean).join(" "),
      batchNo: required(l.batchNo, `${medicine.name}: enter the batch number.`, 30).toUpperCase(),
      expiry,
      packs,
      freePacks,
      unitsPerPack: medicine.unitsPerPack,
      packCostPaise,
      packMrpPaise,
      taxRate: rate,
      totalPaise: taxable + tax,
      taxable,
    };
  });
  const taxablePaise = sum(lines, (l) => l.taxable);
  const totalPaise = sum(lines, (l) => l.totalPaise);

  let purchase: IPurchase;
  try {
    const created = await Purchase.create({
      org,
      purchaseNo: await documentNo(org, "purchase", "PU"),
      supplier: supplier._id,
      supplierName: supplier.name,
      invoiceNo,
      invoiceOn,
      lines: lines.map(({ taxable: _taxable, ...line }) => line),
      taxablePaise,
      taxPaise: totalPaise - taxablePaise,
      totalPaise,
      requestKey,
      by: byUser(req),
    });
    purchase = created.toObject();
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    const first = await find();
    if (!first) return fail(409, "This supplier invoice is already entered.");
    await postPurchase(first);
    return ok(res, purchaseView(first));
  }
  await postPurchase(purchase);
  await logActivity(req, { action: "create", entity: "purchase", entityId: purchase._id, summary: `Received stock ${purchase.purchaseNo}, invoice ${invoiceNo}` });
  ok(res, purchaseView(purchase), 201);
});

/* ---------- Sales ---------- */

export const toDispense = handle(async (req, res) => {
  const q = text(req.query.q, 80);
  ok(res, await prescriptionsToDispense(req, { date: req.query.date ? calendarDay(req.query.date) : q ? undefined : today(), q }));
});

export const listSales = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { query } = req;
  const filter: FilterQuery<ISale> = { org: req.orgId, state: "posted" };
  if (query.q) filter.$or = [{ saleNo: rx(query.q) }, { customerName: rx(query.q) }, { customerPhone: rx(query.q) }];
  if (hasDates(req) || !query.q) {
    const { from, to } = rangeOf(req);
    filter.createdAt = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  }
  const [items, total] = await Promise.all([Sale.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Sale.countDocuments(filter)]);
  list(res, await saleViews(req, items), total, req);
});

export const getSale = handle(async (req, res) => {
  const sale = await Sale.findOne({ _id: objectId(req.params.id), org: req.orgId, state: "posted" }).lean();
  ok(res, (await saleViews(req, [sale ?? fail(404, NOT_FOUND)]))[0]);
});

/** Who the medicines are for and who prescribed them, taken from the prescription or the admission when there is one. */
async function readBuyer(req: Request) {
  const { orgId: org, body } = req;
  const buyer = {
    patient: undefined as Types.ObjectId | undefined,
    consultation: undefined as Types.ObjectId | undefined,
    admission: undefined as Types.ObjectId | undefined,
    customerName: text(body.customerName, 100),
    customerPhone: body.customerPhone ? phoneNumber(body.customerPhone) : "",
    prescriberName: text(body.prescriberName, 100),
    prescriberAddress: text(body.prescriberAddress, 200),
  };
  if (body.consultation && body.admission) fail(400, "Choose a prescription or an admission, not both.");
  let hospitalDoctor: string | undefined;
  if (body.consultation) {
    const rxRow = await Consultation.findOne({ _id: objectId(body.consultation, "Prescription"), org, status: "signed" }).select("patient doctorSnapshot").lean();
    if (!rxRow) return fail(404, NOT_FOUND);
    buyer.consultation = rxRow._id;
    buyer.patient = rxRow.patient;
    hospitalDoctor = rxRow.doctorSnapshot?.name;
  } else if (body.admission) {
    const stay = await openAdmission(org, objectId(body.admission, "Admission"));
    buyer.admission = stay._id;
    buyer.patient = stay.patient;
    hospitalDoctor = (await Doctor.findOne({ _id: stay.doctor, org }).select("name").lean())?.name;
  }
  if (body.patient) {
    const chosen = objectId(body.patient, "Patient");
    if (buyer.patient && !buyer.patient.equals(chosen)) fail(400, "The prescription belongs to another patient.");
    buyer.patient = chosen;
  }
  if (buyer.patient) {
    const patient = await Patient.findOne({ _id: buyer.patient, org }).select("name phone").lean();
    if (!patient) return fail(404, NOT_FOUND);
    buyer.customerName ||= patient.name;
    buyer.customerPhone ||= patient.phone;
  }
  if (hospitalDoctor) {
    const hospital = await Org.findById(org).select("name address city").lean();
    buyer.prescriberName = hospitalDoctor;
    buyer.prescriberAddress = [hospital?.name, hospital?.address, hospital?.city].filter(Boolean).join(", ");
  }
  return buyer;
}

export const createSale = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const requestKey = requestKeyOf(body.requestKey);
  const payment = readInlinePayment(req);
  if (payment && body.admission) fail(400, "This sale goes on the inpatient bill. Take a deposit instead.");

  /** Takes the sale to the end, however far an earlier try of the same request got. */
  const finish = async (saleId: Types.ObjectId, status: number) => {
    const sale = await finishSale(saleId, org);
    if (sale.bill && payment) {
      const bill = await Bill.findOne({ _id: sale.bill, org }).lean();
      if (bill) await payWithBill(bill, payment, requestKey, byUser(req));
    }
    if (status === 201) await logActivity(req, { action: "create", entity: "sale", entityId: sale._id, summary: `Sold medicines ${sale.saleNo}` });
    ok(res, (await saleViews(req, [sale]))[0], status);
  };
  const repeat = await Sale.findOne({ org, requestKey }).select("_id").lean();
  if (repeat) return finish(repeat._id, 200);

  const input = rows(body.lines, "medicine", 60).map((l) => ({
    medicine: objectId(l.medicine, "Medicine"),
    units: whole(l.units, "Units", 1, 100_000),
    batch: l.batch ? objectId(l.batch, "Batch") : undefined,
    discountPaise: l.discountPaise ? paise(l.discountPaise, "Discount") : 0,
  }));
  const [buyer, medicines] = await Promise.all([readBuyer(req), Medicine.find({ org, _id: { $in: input.map((l) => l.medicine) } }).lean()]);
  const byId = new Map(medicines.map((m) => [String(m._id), m]));
  const wanted: Wanted[] = input.map((l) => ({ ...l, medicine: byId.get(String(l.medicine)) ?? fail(400, "Choose a medicine from the list.") }));

  if (wanted.some((w) => w.medicine.schedule === "X")) fail(400, "Schedule X medicines are not supported. Use your manual register.");
  const controlled = wanted.find((w) => w.medicine.schedule === "H" || w.medicine.schedule === "H1");
  if (controlled) {
    const prescribed = buyer.consultation || buyer.admission || (buyer.prescriberName && buyer.prescriberAddress);
    if (!prescribed) fail(400, `${controlled.medicine.name} needs a prescription. Enter the doctor's name and address.`);
    if (!buyer.customerName) fail(400, `Enter the customer's name to sell ${controlled.medicine.name}.`);
  }

  const inpatient = Boolean(buyer.admission);
  let lines: Awaited<ReturnType<typeof allocate>>;
  try {
    lines = await allocate(org, wanted, await saleTaxed(org, inpatient));
  } catch (err) {
    // The first copy of this request may be the one that took the last units.
    const first = await Sale.findOne({ org, requestKey }).select("_id").lean();
    if (!first) throw err;
    return finish(first._id, 200);
  }
  const discount = sum(lines, (l) => l.discountPaise);
  if (discount) checkDiscount(req, discount, sum(lines, (l) => l.totalPaise) + discount, (await hospitalSettings(org)).maxDiscountPct, "Pharmacy discount");

  let sale: ISale;
  try {
    const created = await Sale.create({ ...buyer, org, saleNo: await documentNo(org, "sale", "PH"), lines, totalPaise: saleTotal(lines, inpatient), requestKey, by: byUser(req) });
    sale = created.toObject();
  } catch (err) {
    const first = isDuplicate(err) ? await Sale.findOne({ org, requestKey }).select("_id").lean() : null;
    if (!first) throw err;
    return finish(first._id, 200);
  }
  await finish(sale._id, 201);
});

export const createReturn = handle(async (req, res) => {
  const seen = new Set<string>();
  const lines = rows(req.body.lines, "medicine", 60).map((l) => {
    const line = objectId(l.line, "Line");
    if (seen.has(String(line))) fail(400, "A medicine is listed twice.");
    seen.add(String(line));
    return { line, units: whole(l.units, "Units", 1, 100_000), restock: l.restock === true };
  });
  const sale = await returnSale(req.orgId, objectId(req.params.id), { lines, reason: reasonText(req.body.reason), requestKey: requestKeyOf(req.body.requestKey), by: byUser(req) });
  await logActivity(req, { action: "return", entity: "sale", entityId: sale._id, summary: `Took back medicines of ${sale.saleNo}` });
  ok(res, (await saleViews(req, [sale]))[0]);
});
