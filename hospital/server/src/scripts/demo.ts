import "dotenv/config";
import crypto from "crypto";
import type { Request } from "express";
import mongoose, { Types } from "mongoose";
import { OWNER_KEY } from "../config/actions";
import type { AppointmentStatus, DrugSchedule, MedicineForm, PaymentMode, ServiceGroup, WardType } from "../config/lists";
import { ALL_PERMISSIONS } from "../config/permissions";
import AccessEntry from "../models/accessEntry.model";
import "../models/accessGrant.model";
import "../models/activityLog.model";
import Admission from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Bed from "../models/bed.model";
import Bill, { type IBill } from "../models/bill.model";
import Charge, { type ICharge } from "../models/charge.model";
import type { IRxItem } from "../models/clinicalParts";
import Consultation from "../models/consultation.model";
import { nextNumber } from "../models/counter.model";
import DischargeSummary from "../models/dischargeSummary.model";
import Doctor from "../models/doctor.model";
import Dose from "../models/dose.model";
import LabOrder from "../models/labOrder.model";
import LabTest from "../models/labTest.model";
import "../models/loginHistory.model";
import MedicationOrder from "../models/medicationOrder.model";
import Medicine, { type IMedicine } from "../models/medicine.model";
import Org from "../models/org.model";
import type { By } from "../models/parts";
import Patient from "../models/patient.model";
import Payment from "../models/payment.model";
import ProgressNote from "../models/progressNote.model";
import Purchase from "../models/purchase.model";
import RxTemplate from "../models/rxTemplate.model";
import Sale from "../models/sale.model";
import Service, { type IService } from "../models/service.model";
import "../models/session.model";
import StockMove from "../models/stockMove.model";
import Supplier from "../models/supplier.model";
import User from "../models/user.model";
import Vitals from "../models/vitals.model";
import Ward from "../models/ward.model";
import { chargeItem, insertBill, makeFinalBill } from "../services/bill.service";
import { addCharge, addCharges } from "../services/charge.service";
import { applyResults, blankResults } from "../services/lab.service";
import { ageDays, ageYearsOf, nameKeyOf } from "../services/patient.service";
import { recordPayment } from "../services/payment.service";
import { ensureRoles } from "../services/role.service";
import { allocate, finishSale, returnSale, saleTotal } from "../services/sale.service";
import { DEFAULT_SETTINGS } from "../services/settings.service";
import { postPurchase } from "../services/stock.service";
import { momentOf } from "../utils/input";
import { documentNo, sum } from "../utils/money";
import { addDays, dayRange, today, weekday } from "../utils/time";
import { assertLocalDatabase } from "./local-only";

/** Fills the local database with one made-up hospital. Every person, brand and value here is fictional. */

const DAY = today();
const NOW = Date.now();
const MINUTE = 60_000;
const MODES: PaymentMode[] = ["cash", "upi", "card", "upi", "cash", "bank"];

/** The same numbers on every run. */
let seed = 20260;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const at = <T>(items: readonly T[], index: number): T => items[index % items.length];

let keys = 0;
const key = () => `demo-${++keys}`;
const code = () => crypto.createHash("sha256").update(`track:${++keys}`).digest("base64url").slice(0, 22);

/** Some minutes ago, but never before today began. */
const ago = (minutes: number) => new Date(Math.max(NOW - minutes * MINUTE, dayRange(DAY).start.getTime() + MINUTE));

const monthEnd = (months: number) => {
  const [y, m] = DAY.split("-").map(Number);
  return new Date(Date.UTC(y, m + months, 0)).toISOString().slice(0, 10);
};

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Anaya", "Kabir", "Myra", "Ishaan", "Tara", "Reyansh", "Suresh", "Meena",
  "Ramesh", "Kavita", "Sunil", "Asha", "Mahesh", "Rekha", "Vikram", "Pooja", "Anil", "Neha",
  "Rajesh", "Sunita", "Harish", "Geeta", "Mohan", "Usha", "Dinesh", "Lata", "Prakash", "Nisha",
  "Gopal", "Sarita", "Naresh", "Kiran", "Farhan", "Zoya", "Joseph", "Maria", "Balbir", "Kiran",
];
const FEMALE = new Set(["Anaya", "Myra", "Tara", "Meena", "Kavita", "Asha", "Rekha", "Pooja", "Neha", "Sunita", "Geeta", "Usha", "Lata", "Nisha", "Sarita", "Kiran", "Zoya", "Maria"]);
const AGES = [0, 2, 4, 5, 7, 9, 12, 14, 45, 38, 52, 29, 61, 34, 47, 58, 33, 26, 41, 31, 66, 49, 71, 55, 39, 63, 28, 44, 57, 24, 82, 36, 50, 46, 30, 27, 68, 35, 75, 46];

const LOGINS = [
  [OWNER_KEY, "Owner Demo"],
  ["admin", "Admin Demo"],
  ["doctor", "Dr. Arjun Demo"],
  ["nurse", "Nurse Demo"],
  ["reception", "Reception Demo"],
  ["billing", "Billing Demo"],
  ["pharmacist", "Pharmacist Demo"],
  ["lab", "Lab Demo"],
  ["pathologist", "Dr. Leela Demo"],
] as const;

const SERVICES: [string, string, ServiceGroup, number][] = [
  ["Dressing, small", "DRS1", "procedure", 25_000],
  ["Dressing, large", "DRS2", "procedure", 50_000],
  ["Injection charge", "INJ1", "nursing", 10_000],
  ["Nebulisation", "NEB1", "nursing", 20_000],
  ["ECG", "ECG1", "procedure", 35_000],
  ["Nursing care, per day", "NUR1", "nursing", 60_000],
  ["Registration card", "REG1", "other", 5_000],
  ["Glove set", "GLV1", "consumable", 8_000],
];

const WARDS: [string, WardType, string, number, string, number][] = [
  ["General Ward", "general", "Ground floor", 120_000, "G", 8],
  ["Semi-private Ward", "semi_private", "First floor", 300_000, "S", 4],
  ["Private Rooms", "private", "First floor", 650_000, "P", 4],
  ["ICU", "icu", "Second floor", 900_000, "I", 4],
  ["Emergency", "emergency", "Ground floor", 200_000, "E", 2],
];

type DemoParameter = [name: string, unit: string, low: number, high: number, criticalLow: number | null, criticalHigh: number | null, decimals: number];
const TESTS: [string, string, string, string, number, DemoParameter[]][] = [
  ["Complete blood count", "CBC", "Haematology", "Blood, EDTA", 35_000, [["Haemoglobin", "g/dL", 12, 16, 7, 20, 1], ["White cells", "/uL", 4000, 11000, 2000, 30000, 0], ["Platelets", "/uL", 150000, 400000, 50000, 1000000, 0]]],
  ["Blood sugar, fasting", "FBS", "Biochemistry", "Blood, fluoride", 10_000, [["Glucose, fasting", "mg/dL", 70, 100, 50, 400, 0]]],
  ["Blood sugar, random", "RBS", "Biochemistry", "Blood, fluoride", 10_000, [["Glucose, random", "mg/dL", 70, 140, 50, 400, 0]]],
  ["Kidney function", "KFT", "Biochemistry", "Blood, serum", 60_000, [["Creatinine", "mg/dL", 0.6, 1.2, null, 5, 2], ["Urea", "mg/dL", 15, 40, null, 150, 0]]],
  ["Liver function", "LFT", "Biochemistry", "Blood, serum", 70_000, [["Bilirubin, total", "mg/dL", 0.2, 1.2, null, 12, 1], ["SGPT", "U/L", 5, 40, null, 1000, 0]]],
  ["Electrolytes", "ELEC", "Biochemistry", "Blood, serum", 45_000, [["Sodium", "mmol/L", 135, 145, 120, 160, 0], ["Potassium", "mmol/L", 3.5, 5, 2.5, 6.5, 1]]],
  ["Lipid profile", "LIPID", "Biochemistry", "Blood, serum", 65_000, [["Total cholesterol", "mg/dL", 100, 200, null, null, 0], ["Triglycerides", "mg/dL", 50, 150, null, null, 0]]],
  ["Thyroid stimulating hormone", "TSH", "Biochemistry", "Blood, serum", 40_000, [["TSH", "mIU/L", 0.4, 4, null, null, 2]]],
  ["ESR", "ESR", "Haematology", "Blood, EDTA", 12_000, [["ESR, first hour", "mm", 0, 20, null, null, 0]]],
  ["CRP", "CRP", "Biochemistry", "Blood, serum", 45_000, [["CRP", "mg/L", 0, 6, null, null, 1]]],
  ["Calcium", "CAL", "Biochemistry", "Blood, serum", 25_000, [["Calcium", "mg/dL", 8.5, 10.5, 6.5, 13, 1]]],
  ["Uric acid", "URIC", "Biochemistry", "Blood, serum", 22_000, [["Uric acid", "mg/dL", 3, 7, null, null, 1]]],
];

const BRANDS = [
  "Amvora", "Belnox", "Calmira", "Dorvita", "Elzana", "Fermiq", "Gastrova", "Helvio", "Ivorin", "Jalmeda",
  "Kelvona", "Lumivex", "Mirazol", "Nexaro", "Orbivit", "Penvera", "Quenzia", "Rovital", "Solmira", "Tazvion",
  "Ulmera", "Vernova", "Welbrin", "Xeniva", "Yolvita", "Zenmora", "Abrilex", "Brivona", "Cortiva", "Denzor",
  "Evolux", "Fluvera", "Glimora", "Hydrovex", "Inzola", "Kordiva", "Lentavo", "Morvika", "Nolvexa", "Optivar",
];
const FORMS: MedicineForm[] = ["tablet", "tablet", "capsule", "syrup", "tablet", "injection", "tablet", "ointment"];

const NOTE = "Demo entry. Not a real patient and not medical advice.";

async function main() {
  const password = process.env.DEMO_PASSWORD ?? "";
  if (password.length < 8) throw new Error("Set DEMO_PASSWORD (8+ characters) in server/.env first");
  const uri = assertLocalDatabase(process.env.MONGODB_URI);
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  if (`/${mongoose.connection.name}` !== new URL(uri).pathname) throw new Error("Demo data opened another database than MONGODB_URI names");
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));

  /* ---------- Hospital, logins, doctors ---------- */

  const hospital = await Org.create({
    name: "Demo Hospital, Sector 00",
    slug: "demo-hospital",
    phone: "+919000000000",
    address: "Sector 00, Demo Road",
    city: "Demo City",
    state: "Demo State",
    pincode: "000000",
    gstin: "",
    settings: { ...DEFAULT_SETTINGS, registrationNo: "DEMO-HOSP-0001", drugLicenceNo: "DEMO-DL-0001", printFooter: "Demo data. Not a real patient.", privacyNotice: "Demo notice. Replace this text before using the product." },
  });
  const org = hospital._id;
  const roles = await ensureRoles(org);
  const users = new Map<string, { _id: Types.ObjectId; name: string; email: string }>();
  for (const [role, name] of LOGINS) {
    const email = `${role}@hospital.demo`;
    const user = await User.create({ org, name, email, password, role: roles[role]._id });
    users.set(role, { _id: user._id, name, email });
  }
  const by = (role: string): By => ({ _id: users.get(role)!._id, name: users.get(role)!.name });

  const schedule = [1, 2, 3, 4, 5, 6].flatMap((day) => [{ day, from: "09:00", to: "13:00" }, { day, from: "17:00", to: "20:00" }]);
  const doctorRows = [
    ["Dr. Arjun Demo", "MBBS, MD", "General Medicine", "GM", "Room 1", 50_000, 30_000],
    ["Dr. Nandini Demo", "MBBS, DCH", "Paediatrics", "PD", "Room 2", 60_000, 35_000],
    ["Dr. Rohan Demo", "MBBS, MS", "Orthopaedics", "OR", "Room 3", 70_000, 40_000],
    ["Dr. Farida Demo", "MBBS, MS", "Gynaecology", "GY", "Room 4", 70_000, 40_000],
  ] as const;
  const doctors = (
    await Doctor.insertMany(
      doctorRows.map(([name, qualification, department, tokenCode, room, opdFeePaise, followUpFeePaise], i) => ({
        org,
        name,
        qualification,
        department,
        tokenCode,
        room,
        opdFeePaise,
        followUpFeePaise,
        regNo: `DEMO-000${i + 1}`,
        regCouncil: "Demo Medical Council",
        followUpDays: 7,
        slotMinutes: 10,
        schedule,
        leaves: i === 1 ? [{ date: addDays(DAY, 1), reason: "Personal leave" }] : [],
        ...(i === 0 ? { user: users.get("doctor")!._id } : {}),
      })),
    )
  ).map((d) => d.toObject());
  await User.updateOne({ _id: users.get("doctor")!._id }, { linkedTo: doctors[0]._id });
  type DemoDoctor = (typeof doctors)[number];

  const services: IService[] = (await Service.insertMany(SERVICES.map(([name, serviceCode, group, pricePaise]) => ({ org, name, code: serviceCode, group, pricePaise, taxRate: 0 as const })))).map((s) => s.toObject());

  /* ---------- Patients ---------- */

  const patientRows = [];
  for (const [i, first] of FIRST_NAMES.entries()) {
    // 39 and 33 are the likely duplicate pair: same name and age, another phone.
    const name = `${first} ${i % 2 ? "Sample" : "Demo"}`;
    const age = AGES[i];
    const allergic = i >= 10 && i < 15;
    const phoneOf = i === 9 ? 8 : i; // Two members of one family share a phone.
    const registered = addDays(DAY, -(i < 3 ? 0 : 31 + (i % 25)));
    patientRows.push({
      org,
      uhid: `UH${String(await nextNumber(org, "uhid")).padStart(6, "0")}`,
      name,
      nameKey: nameKeyOf(name),
      sex: FEMALE.has(first) ? ("female" as const) : ("male" as const),
      ...(i < 8 ? { dob: i === 0 ? addDays(DAY, -183) : addDays(DAY, -(age * 365 + 60 + i)) } : { ageYears: age, ageOn: registered }),
      phone: `+91${9_000_000_001 + phoneOf}`,
      address: `House ${i + 1}, Sector 00`,
      city: "Demo City",
      pincode: "000000",
      guardianName: i < 8 ? "Parent Demo" : "",
      ...(i % 3 === 0 ? { bloodGroup: at(["O+", "A+", "B+", "AB+", "O-"] as const, i / 3) } : {}),
      allergyStatus: allergic ? ("listed" as const) : i >= 30 ? ("not_asked" as const) : ("none_known" as const),
      allergies: allergic ? [{ substance: at(["Penicillin", "Demo ingredient 3", "Latex"], i), reaction: at(["Rash", "Swelling", "Itching"], i), severity: at(["moderate", "severe", "mild"] as const, i) }] : [],
      conditions: i >= 20 && i < 26 ? ["Demo long-term condition"] : [],
      messageConsent: false,
      noticeGivenAt: dayRange(registered).start,
      createdAt: new Date(Math.min(dayRange(registered).start.getTime() + 10 * 60 * MINUTE, NOW)),
    });
  }
  const patients = (await Patient.insertMany(patientRows)).map((p) => p.toObject());
  type DemoPatient = (typeof patients)[number];

  const doctorFor = (p: DemoPatient, n: number): DemoDoctor => {
    if (ageYearsOf(p) < 16) return doctors[1];
    if (n % 3 === 1) return doctors[2];
    return n % 3 === 2 && p.sex === "female" ? doctors[3] : doctors[0];
  };
  const snapshot = (d: DemoDoctor) => ({ name: d.name, qualification: d.qualification, department: d.department, regNo: d.regNo, regCouncil: d.regCouncil });

  /* ---------- Medicines and stock ---------- */

  const medicines: IMedicine[] = (
    await Medicine.insertMany(
      BRANDS.map((name, i) => {
        const form = at(FORMS, i);
        const loose = form === "tablet" || form === "capsule";
        const schedule: DrugSchedule = i >= 20 && i < 23 ? "H1" : i % 4 === 3 ? "H" : "none";
        return {
          org,
          name,
          generic: `Demo ingredient ${i + 1}`,
          strength: loose ? at(["5 mg", "10 mg", "250 mg", "500 mg"], i) : form === "syrup" ? "100 ml" : "",
          form,
          manufacturer: at(["Demo Pharma One", "Demo Pharma Two", "Demo Pharma Three"], i),
          hsn: "3004",
          schedule,
          taxRate: 5 as const,
          unit: loose ? form : "unit",
          unitsPerPack: loose ? 10 : 1,
          reorderUnits: i >= 35 ? 60 : loose ? 40 : 5,
          rack: `R${Math.floor(i / 8) + 1}-${(i % 8) + 1}`,
          allergyGroups: name === "Penvera" ? ["penicillin"] : [],
        };
      }),
    )
  ).map((m) => m.toObject());

  const suppliers = await Supplier.insertMany(["Demo Distributors", "Sample Medical Agency", "Sector 00 Surgicals"].map((name, i) => ({ org, name, phone: `+91${9_000_000_901 + i}`, drugLicenceNo: `DEMO-SUP-${i + 1}`, address: "Sector 00" })));
  // Five invoices of twelve lines make 60 batches. The first 40 cover every medicine, the rest are second batches.
  for (let p = 0; p < 5; p++) {
    const receivedOn = addDays(DAY, -[120, 90, 60, 30, 10][p]);
    const lines = Array.from({ length: 12 }, (_, l) => {
      const n = p * 12 + l;
      const medicine = medicines[n % 40];
      const packMrpPaise = 4_500 + (n % 40) * 350;
      const packCostPaise = Math.round(packMrpPaise * 0.7);
      const packs = n % 40 >= 35 ? 2 : medicine.unitsPerPack === 1 ? 30 : 25;
      const taxable = packs * packCostPaise;
      const expiry = n === 2 ? monthEnd(-1) : n >= 3 && n < 7 ? monthEnd(1) : monthEnd(12 + (n % 12));
      return { medicine: medicine._id, name: [medicine.name, medicine.strength].filter(Boolean).join(" "), batchNo: `DM${String(n + 1).padStart(3, "0")}`, expiry, packs, freePacks: 0, unitsPerPack: medicine.unitsPerPack, packCostPaise, packMrpPaise, taxRate: medicine.taxRate, totalPaise: taxable + Math.round((taxable * medicine.taxRate) / 100) };
    });
    const taxablePaise = sum(lines, (l) => l.packs * l.packCostPaise);
    const totalPaise = sum(lines, (l) => l.totalPaise);
    const supplier = at(suppliers, p);
    const when = momentOf(receivedOn, "11:00");
    const purchase = await Purchase.create({ org, purchaseNo: await documentNo(org, "purchase", "PU"), supplier: supplier._id, supplierName: supplier.name, invoiceNo: `DEMO-INV-${p + 1}`, invoiceOn: receivedOn, lines, taxablePaise, taxPaise: totalPaise - taxablePaise, totalPaise, by: by("pharmacist"), requestKey: key(), createdAt: when });
    await postPurchase(purchase.toObject());
    await StockMove.collection.updateMany({ org, reference: purchase.purchaseNo }, { $set: { createdAt: when } });
  }

  const rxItem = (n: number): IRxItem => {
    const m = medicines[n % 20];
    return { medicine: m._id, name: m.name, strength: m.strength, form: m.form, dose: "Demo dose", route: "oral", frequency: at(["1-0-1", "1-0-0", "0-0-1"], n), timing: at(["After food", "Before food"], n), durationDays: at([3, 5, 7], n), instructions: "Demo entry" };
  };

  /* ---------- Money helpers ---------- */

  /** Moves a finished bill and its payments to the day they belong to. */
  async function backdate(bill: Types.ObjectId, when: Date) {
    await Bill.collection.updateOne({ _id: bill, org }, { $set: { date: today(when), createdAt: when } });
    await Payment.collection.updateMany({ bill, org }, { $set: { at: when, createdAt: when } });
  }

  async function counterBill(p: DemoPatient, charges: ICharge[], paidShare: number, when: Date): Promise<IBill> {
    const _id = new Types.ObjectId();
    await Charge.updateMany({ org, _id: { $in: charges.map((c) => c._id) } }, { status: "billed", bill: _id });
    const bill = await insertBill(
      { _id, org, kind: charges.every((c) => c.kind === "lab") ? "lab" : "opd", patient: p._id, customerName: p.name, appointment: charges[0].appointment, doctor: charges[0].doctor, requestKey: key(), by: by("reception") },
      charges.map(chargeItem),
    );
    const amountPaise = Math.round((bill.totalPaise * paidShare) / 100) * 100;
    if (amountPaise) await recordPayment({ org, kind: "payment", bill: _id, patient: p._id, patientName: p.name, mode: at(MODES, keys), amountPaise, reference: "", requestKey: key(), by: by("reception") });
    await backdate(_id, when);
    return bill;
  }

  const visitCharge = (visit: { _id: Types.ObjectId; patient: Types.ObjectId; doctor: Types.ObjectId; date: string; feePaise: number }, doctor: DemoDoctor) =>
    addCharge({ org, patient: visit.patient, visit: visit._id, doctor: visit.doctor, name: `Consultation, ${doctor.name}`, quantity: 1, unitPaise: visit.feePaise, date: visit.date, source: "opd", sourceId: visit._id, by: by("reception") });

  const vitalsValues = (p: DemoPatient, n: number) => {
    const child = ageYearsOf(p) < 13;
    return { tempF: 98 + (n % 4) * 0.4, pulse: (child ? 95 : 72) + (n % 12), respRate: (child ? 22 : 16) + (n % 3), spo2: 97 + (n % 3), weightKg: child ? 6 + ageYearsOf(p) * 3 : 52 + (n % 30), ...(child ? {} : { bpSys: 112 + (n % 20), bpDia: 72 + (n % 12) }) };
  };

  /* ---------- Past visits ---------- */

  type Visit = { patient: DemoPatient; doctor: DemoDoctor; consultation: Types.ObjectId; date: string };
  const past: Visit[] = [];
  const lastSeen = new Map<string, string>();
  const days = Array.from({ length: 30 }, (_, i) => addDays(DAY, i - 30)).filter((d) => weekday(d) !== 0);
  for (const [d, date] of days.entries()) {
    const visitCount = Math.floor(((d + 1) * 120) / days.length) - Math.floor((d * 120) / days.length);
    const tokens = new Map<string, number>();
    for (let v = 0; v < visitCount; v++) {
      const n = past.length;
      // Every ninth visit is the follow-up of one a few days earlier.
      const earlier = n % 9 === 8 ? past[n - 20] : undefined;
      const p = earlier?.patient ?? patients[3 + ((n * 7) % 37)];
      const doctor = earlier?.doctor ?? doctorFor(p, n);
      const tokenNo = (tokens.get(doctor.tokenCode) ?? 0) + 1;
      tokens.set(doctor.tokenCode, tokenNo);
      const walkIn = n % 3 === 0;
      const slot = `${String(9 + Math.floor(tokenNo / 6)).padStart(2, "0")}:${(tokenNo % 6) * 10 || "00"}`;
      const start = momentOf(date, slot);
      const pair = `${p._id}:${doctor._id}`;
      const before = lastSeen.get(pair);
      const isFollowUp = Boolean(before && before >= addDays(date, -doctor.followUpDays));
      lastSeen.set(pair, date);
      const visit = await Appointment.create({
        org,
        patient: p._id,
        doctor: doctor._id,
        date,
        ...(walkIn ? {} : { slot, slotKey: `${doctor._id}:${date}:${slot}` }),
        walkIn,
        tokenNo,
        priority: ageYearsOf(p) >= 65 ? "senior" : "normal",
        status: "done",
        reason: "Demo visit",
        isFollowUp,
        feePaise: isFollowUp ? doctor.followUpFeePaise : doctor.opdFeePaise,
        arrivedAt: new Date(start.getTime() - between(5, 25) * MINUTE),
        queueAt: start,
        startedAt: new Date(start.getTime() + between(0, 10) * MINUTE),
        doneAt: new Date(start.getTime() + between(12, 20) * MINUTE),
        trackCode: code(),
        by: by("reception"),
        createdAt: new Date(start.getTime() - 60 * MINUTE),
      });
      const signedAt = visit.doneAt!;
      const consultation = await Consultation.create({
        org,
        rxNo: `RX-${String(await nextNumber(org, "rx")).padStart(6, "0")}`,
        appointment: visit._id,
        patient: p._id,
        patientName: p.name,
        doctor: doctor._id,
        doctorSnapshot: snapshot(doctor),
        date,
        complaint: at(["Demo complaint, two days", "Demo complaint, one week", "Routine check"], n),
        examination: "Demo findings",
        diagnoses: [at(["Demo diagnosis A", "Demo diagnosis B", "Routine review"], n)],
        items: [rxItem(n), ...(n % 2 ? [rxItem(n + 5)] : [])],
        advice: NOTE,
        status: "signed",
        signedAt,
        version: 1,
        createdAt: visit.startedAt,
      });
      await Vitals.create({ org, patient: p._id, appointment: visit._id, at: visit.arrivedAt!, by: by("nurse"), ...vitalsValues(p, n) });
      const charges = [await visitCharge(visit, doctor)];
      if (n % 6 === 0) {
        const service = at(services.slice(0, 5), n / 6);
        charges.push(await addCharge({ org, patient: p._id, visit: visit._id, service: service._id, doctor: doctor._id, name: service.name, quantity: 1, unitPaise: service.pricePaise, date, source: "service", sourceId: key(), by: by("reception") }));
      }
      // Two bills stay part paid.
      await counterBill(p, charges, n === 70 || n === 104 ? 0.5 : 1, signedAt);
      past.push({ patient: p, doctor, consultation: consultation._id, date });
    }
  }
  // Six follow-ups this week, each for another patient.
  const recent = [...new Map([...past].reverse().map((v) => [String(v.patient._id), v])).values()].slice(0, 6);
  for (const [i, v] of recent.entries()) await Consultation.updateOne({ _id: v.consultation, org }, { followUpOn: addDays(DAY, i) });

  await RxTemplate.create({ org, doctor: doctors[0]._id, name: "Demo template: review", diagnoses: ["Routine review"], items: [rxItem(1)], advice: NOTE });
  await RxTemplate.create({ org, doctor: doctors[0]._id, name: "Demo template: two medicines", diagnoses: ["Demo diagnosis A"], items: [rxItem(2), rxItem(4)], advice: NOTE });

  /* ---------- Today's visits ---------- */

  const adults = patients.filter((p) => ageYearsOf(p) >= 18);
  const women = adults.filter((p) => p.sex === "female");
  const todays: [doctor: number, status: AppointmentStatus, patient: DemoPatient, minutes: number][] = [
    [0, "done", adults[14], 170],
    [0, "done", adults[15], 150],
    [0, "done", adults[16], 130],
    [0, "in_consult", adults[17], 95],
    [0, "on_hold", adults[18], 110],
    [0, "skipped", adults[19], 90],
    [0, "waiting", adults[20], 80],
    [0, "waiting", adults[21], 70],
    [0, "waiting", adults[22], 62],
    [0, "waiting", adults[23], 45],
    [0, "waiting", adults[24], 30],
    [0, "waiting", adults[25], 15],
    [1, "waiting", patients[0], 20],
    [1, "booked", patients[1], 0],
    [2, "booked", adults[26], 0],
    [2, "no_show", adults[27], 0],
    [3, "booked", women[women.length - 1], 0],
    [3, "cancelled", women[women.length - 2], 0],
  ];
  const holdOrDone: { visit: Types.ObjectId; patient: DemoPatient; status: AppointmentStatus }[] = [];
  const todayRx: { consultation: Types.ObjectId; patient: DemoPatient; doctor: DemoDoctor }[] = [];
  for (const [i, [d, status, p, minutes]] of todays.entries()) {
    const doctor = doctors[d];
    const came = !["booked", "cancelled", "no_show"].includes(status);
    const open = came ? status !== "done" : status === "booked";
    const slot = `${17 + Math.floor(i / 6)}:${(i % 6) * 10 || "00"}`;
    const arrivedAt = came ? ago(minutes) : undefined;
    const started = status === "done" || status === "in_consult" || status === "on_hold";
    const visit = await Appointment.create({
      org,
      patient: p._id,
      doctor: doctor._id,
      date: DAY,
      walkIn: came,
      ...(came ? { tokenNo: await nextNumber(org, `token:${doctor._id}:${DAY}`), arrivedAt, queueAt: arrivedAt } : { slot }),
      ...(status === "booked" ? { slotKey: `${doctor._id}:${DAY}:${slot}` } : {}),
      ...(open ? { activeKey: `${p._id}:${doctor._id}:${DAY}` } : {}),
      priority: status === "waiting" && i === 9 ? "emergency" : ageYearsOf(p) >= 65 ? "senior" : "normal",
      status,
      reason: "Demo visit",
      isFollowUp: false,
      feePaise: doctor.opdFeePaise,
      ...(started ? { startedAt: ago(status === "in_consult" ? 6 : minutes - 20) } : {}),
      ...(status === "done" ? { doneAt: ago(minutes - 32) } : {}),
      cancelReason: status === "cancelled" ? "Patient asked to cancel" : "",
      trackCode: code(),
      by: by("reception"),
    });
    if (!came) continue;
    const charge = await visitCharge(visit, doctor);
    if (i % 3 !== 2 || status === "done") await counterBill(p, [charge], 1, arrivedAt!);
    if (i % 2 === 0 || started) await Vitals.create({ org, patient: p._id, appointment: visit._id, at: ago(minutes - 5), by: by("nurse"), ...vitalsValues(p, i) });
    if (status === "done" || status === "on_hold") {
      holdOrDone.push({ visit: visit._id, patient: p, status });
      const consultation = await Consultation.create({
        org,
        appointment: visit._id,
        patient: p._id,
        patientName: p.name,
        doctor: doctor._id,
        date: DAY,
        complaint: "Demo complaint, today",
        ...(status === "done"
          ? { rxNo: `RX-${String(await nextNumber(org, "rx")).padStart(6, "0")}`, doctorSnapshot: snapshot(doctor), diagnoses: ["Demo diagnosis A"], items: [rxItem(i), rxItem(i + 8)], advice: NOTE, status: "signed", signedAt: visit.doneAt, version: 1 }
          : { examination: "Waiting for tests" }),
      });
      if (status === "done") todayRx.push({ consultation: consultation._id, patient: p, doctor });
    }
  }

  /* ---------- Wards, beds, admissions ---------- */

  const wards = (await Ward.insertMany(WARDS.map(([name, type, floor, ratePaise], i) => ({ org, name, type, floor, ratePaise, nurses: i < 2 ? [users.get("nurse")!._id] : [] })))).map((w) => w.toObject());
  const beds = (await Bed.insertMany(WARDS.flatMap(([, , , , letter, count], w) => Array.from({ length: count }, (_, i) => ({ org, ward: wards[w]._id, label: `${letter}${i + 1}` }))))).map((b) => b.toObject());
  const wardOf = (id: Types.ObjectId) => wards.find((w) => w._id.equals(id))!;
  const stayIn = (bed: (typeof beds)[number], from: Date, to?: Date) => {
    const ward = wardOf(bed.ward);
    return { bed: bed._id, bedLabel: bed.label, ward: ward._id, wardName: ward.name, wardType: ward.type, ratePaise: ward.ratePaise, from, ...(to ? { to } : {}) };
  };
  /** The final bill code expects a signed-in person; this is the billing login with every permission. */
  const req = { orgId: org, user: { ...by("billing"), org, roleKey: OWNER_KEY, roleName: "Demo", permissions: ALL_PERMISSIONS, linkedTo: null } } as unknown as Request;

  async function deposit(admission: Types.ObjectId, p: DemoPatient, amountPaise: number, when: Date) {
    const paid = await recordPayment({ org, kind: "deposit", admission, patient: p._id, patientName: p.name, mode: at(MODES, keys), amountPaise, reference: "", requestKey: key(), by: by("reception") });
    await Payment.collection.updateOne({ _id: paid._id, org }, { $set: { at: when, createdAt: when } });
  }
  const summaryOf = (p: DemoPatient, doctor: DemoDoctor, admission: Types.ObjectId, signedAt: Date) => ({
    org,
    admission,
    patient: p._id,
    dischargeType: "normal" as const,
    finalDiagnosis: "Demo diagnosis A",
    presentingHistory: "Demo history",
    hospitalCourse: "Demo hospital course",
    conditionAtDischarge: "Stable",
    items: [rxItem(3)],
    advice: NOTE,
    followUpOn: addDays(today(signedAt), 7),
    status: "signed" as const,
    signedBy: { _id: doctor._id, name: doctor.name, regNo: doctor.regNo },
    signedAt,
    version: 1,
  });

  for (let i = 0; i < 12; i++) {
    const p = adults[(i * 2 + 1) % 24];
    const doctor = doctorFor(p, i);
    const length = 1 + (i % 4);
    const inDate = addDays(DAY, -(32 - i * 2));
    const admittedAt = momentOf(inDate, "11:30");
    const dischargedAt = momentOf(addDays(inDate, length), "12:15");
    const bed = beds[(i * 2) % beds.length];
    const admission = await Admission.create({
      org,
      ipdNo: `IP-${String(await nextNumber(org, "ipd")).padStart(6, "0")}`,
      patient: p._id,
      doctor: doctor._id,
      ward: bed.ward,
      bed: bed._id,
      admittedAt,
      dischargedAt,
      status: "discharge_ready",
      reason: "Demo admission",
      attendant: { name: "Attendant Demo", phone: p.phone, relation: "Family" },
      stays: [stayIn(bed, admittedAt, dischargedAt)],
      dischargeType: "normal",
      createdAt: admittedAt,
    });
    await DischargeSummary.create(summaryOf(p, doctor, admission._id, dischargedAt));
    await deposit(admission._id, p, 200_000, admittedAt);
    await addCharge({ org, patient: p._id, admission: admission._id, service: services[5]._id, doctor: doctor._id, name: services[5].name, quantity: length, unitPaise: services[5].pricePaise, date: inDate, source: "service", sourceId: key(), by: by("nurse") });
    const billId = await makeFinalBill(req, admission._id, { requestKey: key(), discountPaise: 0, discountReason: "", maxDiscountPct: 10, by: by("billing") });
    const bill = await Bill.findOne({ _id: billId, org }).lean();
    if (bill && bill.balancePaise > 0) await recordPayment({ org, kind: "payment", bill: billId, patient: p._id, patientName: p.name, mode: at(MODES, keys), amountPaise: bill.balancePaise, reference: "", requestKey: key(), by: by("billing") });
    await backdate(billId, dischargedAt);
    await Admission.updateOne({ _id: admission._id, org }, { status: "discharged" });
  }

  // Beds in use now: five general, one in each other ward.
  const current = [0, 1, 2, 3, 4, 8, 12, 16, 20].map((b) => beds[b]);
  const inHospital: { _id: Types.ObjectId; patient: DemoPatient; doctor: DemoDoctor }[] = [];
  const clock = new Date(NOW + 330 * MINUTE).toISOString();
  const dueTime = `${clock.slice(11, 13)}:${Number(clock.slice(14, 16)) < 30 ? "00" : "30"}`;
  const lateTime = `${String(Math.max(Number(clock.slice(11, 13)) - 3, 0)).padStart(2, "0")}:00`;
  for (const [i, bed] of current.entries()) {
    const p = adults[i];
    const doctor = i % 3 === 2 ? doctors[2] : doctors[0];
    const nights = 1 + (i % 4);
    const admittedAt = momentOf(addDays(DAY, -nights), "10:15");
    const ready = i === 1;
    const _id = new Types.ObjectId();
    await Admission.create({
      _id,
      org,
      ipdNo: `IP-${String(await nextNumber(org, "ipd")).padStart(6, "0")}`,
      patient: p._id,
      activeKey: String(p._id),
      doctor: doctor._id,
      coDoctors: i === 4 ? [doctors[3]._id] : [],
      ward: bed.ward,
      bed: bed._id,
      admittedAt,
      status: ready ? "discharge_ready" : "admitted",
      reason: "Demo admission",
      provisionalDiagnosis: "Demo provisional diagnosis",
      attendant: { name: "Attendant Demo", phone: p.phone, relation: "Family" },
      stays: [stayIn(bed, admittedAt)],
      ...(ready ? { dischargeType: "normal" as const } : {}),
      createdAt: admittedAt,
    });
    await Bed.updateOne({ _id: bed._id, org }, { status: "occupied", admission: _id });
    inHospital.push({ _id, patient: p, doctor });
    if (ready) await DischargeSummary.create(summaryOf(p, doctor, _id, ago(40)));
    await deposit(_id, p, 300_000 + i * 50_000, admittedAt);
    await addCharge({ org, patient: p._id, admission: _id, service: services[5]._id, doctor: doctor._id, name: services[5].name, quantity: nights, unitPaise: services[5].pricePaise, source: "service", sourceId: key(), by: by("nurse") });

    for (let n = 0; n <= nights * 2; n++) {
      const moment = new Date(admittedAt.getTime() + n * 12 * 60 * MINUTE);
      if (moment.getTime() < NOW) await Vitals.create({ org, patient: p._id, admission: _id, at: moment, by: by("nurse"), ...vitalsValues(p, i + n) });
    }
    await ProgressNote.create({ org, admission: _id, patient: p._id, kind: "doctor", text: "Demo doctor note. Patient comfortable.", by: { _id: doctor._id, name: doctor.name }, createdAt: new Date(admittedAt.getTime() + 60 * MINUTE) });
    await ProgressNote.create({ org, admission: _id, patient: p._id, kind: "nurse", text: "Demo nursing note. Rested well.", by: by("nurse"), createdAt: new Date(admittedAt.getTime() + 180 * MINUTE) });

    if (ready) continue;
    const base = { org, admission: _id, patient: p._id, orderedBy: { _id: doctor._id, name: doctor.name }, orderedAt: admittedAt, startOn: today(admittedAt), route: "oral" as const, dose: "Demo dose", instructions: "Demo entry" };
    const timed = await MedicationOrder.create({ ...base, medicine: medicines[i]._id, name: medicines[i].name, times: ["08:00", "20:00"] });
    if (i === 0) await MedicationOrder.create({ ...base, medicine: medicines[10]._id, name: medicines[10].name, times: [dueTime], startOn: DAY, orderedAt: ago(400) });
    if (i === 2) await MedicationOrder.create({ ...base, medicine: medicines[11]._id, name: medicines[11].name, times: [lateTime], startOn: DAY, orderedAt: ago(400) });
    if (i % 3 === 0) await MedicationOrder.create({ ...base, medicine: medicines[12]._id, name: medicines[12].name, times: [], asNeeded: true });
    // Everything up to two hours ago is recorded. One dose was held.
    let given = i !== 3;
    for (let date = today(admittedAt); date <= DAY; date = addDays(date, 1)) {
      for (const time of timed.times) {
        const moment = momentOf(date, time);
        if (moment < admittedAt || moment.getTime() > NOW - 120 * MINUTE) continue;
        await Dose.create({
          org,
          order: timed._id,
          admission: _id,
          patient: p._id,
          date,
          time,
          slotKey: `${timed._id}:${date}:${time}`,
          status: given ? "given" : "held",
          givenAt: new Date(moment.getTime() + between(0, 25) * MINUTE),
          by: by("nurse"),
          note: given ? "" : "Demo reason: held until the doctor's round",
        });
        given = true;
      }
    }
  }
  await Bed.updateMany({ org, _id: { $in: [beds[5]._id, beds[9]._id] } }, { status: "cleaning" });
  await Bed.updateOne({ org, _id: beds[6]._id }, { status: "blocked", note: "Demo: bed under repair" });

  /* ---------- Lab ---------- */

  const tests = (
    await LabTest.insertMany(
      TESTS.map(([name, testCode, department, sampleType, pricePaise, parameters]) => ({
        org,
        name,
        code: testCode,
        department,
        sampleType,
        pricePaise,
        parameters: parameters.map(([label, unit, low, high, criticalLow, criticalHigh, decimals]) => ({
          key: label.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
          name: label,
          unit,
          kind: "number" as const,
          choices: [],
          decimals,
          ranges: [{ sex: "any" as const, ageFromDays: 0, ageToDays: 55_000, low, high, criticalLow, criticalHigh, text: "Demo range" }],
        })),
      })),
    )
  ).map((t) => t.toObject());

  type LabPlan = { state: "ordered" | "collected" | "resulted" | "verified" | "cancelled"; tests: number[]; kind?: "critical" | "high" | "revised"; admission?: number; visit?: number };
  const plans: LabPlan[] = [
    { state: "ordered", tests: [0, 8], visit: 3 },
    { state: "ordered", tests: [3], admission: 3 },
    { state: "collected", tests: [5], admission: 0 },
    { state: "collected", tests: [1, 6], visit: 0 },
    { state: "resulted", tests: [5], kind: "critical", admission: 6 },
    { state: "resulted", tests: [0], visit: 1 },
    { state: "verified", tests: [4, 9], kind: "high", admission: 4 },
    { state: "verified", tests: [7], visit: 2 },
    { state: "verified", tests: [2], kind: "revised", admission: 0 },
    { state: "cancelled", tests: [11], visit: 2 },
  ];
  for (const [i, plan] of plans.entries()) {
    const stay = plan.admission === undefined ? null : inHospital[plan.admission];
    const visit = plan.visit === undefined ? null : holdOrDone[plan.visit];
    const p = (stay ?? visit)!.patient;
    const chosen = plan.tests.map((t) => tests[t]);
    const blank = chosen.map((t) => ({ test: t._id, name: t.name, sampleType: t.sampleType, pricePaise: t.pricePaise, results: blankResults(t.parameters, p.sex, ageDays(p)) }));
    const orderedAt = ago(85 - i * 2);
    const filled = plan.state === "resulted" || plan.state === "verified";
    const enter = (factor: number) =>
      applyResults(
        { tests: blank },
        chosen.flatMap((t) =>
          t.parameters.map((q, n) => {
            const { low, high, criticalHigh } = q.ranges[0];
            const middle = ((low ?? 0) + (high ?? 0)) / 2;
            // The last parameter of a critical order is past its critical limit.
            const value = plan.kind === "critical" && n === t.parameters.length - 1 ? (criticalHigh ?? middle) * 1.05 : middle * factor;
            return { test: String(t._id), key: q.key, value: value.toFixed(q.decimals) };
          }),
        ),
        true,
      );
    const results = filled ? enter(plan.kind === "high" ? 2 : 1) : { tests: blank, hasAbnormal: false, hasCritical: false };
    const order = await LabOrder.create({
      org,
      orderNo: await documentNo(org, "lab-order", "LB"),
      patient: p._id,
      doctor: stay?.doctor._id ?? doctors[0]._id,
      ...(visit ? { appointment: visit.visit } : {}),
      ...(stay ? { admission: stay._id } : {}),
      priority: i === 1 || plan.kind === "critical" ? "urgent" : "routine",
      clinicalNote: "Demo note",
      status: plan.state,
      ...results,
      by: by("doctor"),
      ...(plan.state === "ordered" || plan.state === "cancelled" ? {} : { sampleNo: await documentNo(org, "lab-sample", "S"), collectedAt: new Date(orderedAt.getTime() + 10 * MINUTE), collectedBy: by("lab") }),
      ...(filled ? { resultedAt: ago(60 - i * 3), resultedBy: by("lab") } : {}),
      ...(plan.state === "verified" ? { verifiedAt: ago(25 - i), verifiedBy: by("pathologist") } : {}),
      ...(plan.kind === "revised" ? { revisions: [{ reason: "Demo: value typed wrongly", by: by("pathologist"), at: ago(10), before: { comment: "", tests: enter(1.6).tests } }] } : {}),
      ...(plan.state === "cancelled" ? { cancelReason: "Demo: ordered by mistake" } : {}),
      version: Math.max(["ordered", "collected", "resulted", "verified"].indexOf(plan.state), 0) + (plan.kind === "revised" ? 1 : 0),
      createdAt: orderedAt,
    });
    if (plan.state === "cancelled") continue;
    const charges = await addCharges(
      order.tests.map((t) => ({ org, patient: p._id, visit: order.appointment, admission: order.admission, doctor: order.doctor, labOrder: order._id, name: t.name, quantity: 1, unitPaise: t.pricePaise, source: "lab" as const, sourceId: `${order._id}:${t.test}`, by: by("doctor") })),
    );
    if (visit && plan.state !== "ordered") await counterBill(p, charges, 1, order.collectedAt!);
  }

  /* ---------- Pharmacy sales ---------- */

  const sellable = medicines.map((m, i) => ({ m, i })).filter(({ i }) => i < 35);
  for (let i = 0; i < 25; i++) {
    // The first twenty are on earlier days, except two for inpatients. The rest are today.
    const inpatient = i === 8 ? inHospital[0] : i === 16 ? inHospital[2] : null;
    const source = i < 20 ? past[past.length - 1 - i * 3] : i < 22 ? todayRx[i - 20] : null;
    const picked = [at(sellable, i * 2), at(sellable, i * 2 + 7)].slice(0, 1 + (i % 2));
    // The Schedule H1 medicines are each sold once, against a prescription.
    if (i < 3) picked[0] = sellable[20 + i];
    const lines = await allocate(
      org,
      picked.filter(({ m }) => source || inpatient || m.schedule === "none").concat(!source && !inpatient && picked.every(({ m }) => m.schedule !== "none") ? [sellable[0]] : []).map(({ m }) => ({ medicine: m, units: m.unitsPerPack === 1 ? 1 : between(5, 15), discountPaise: 0 })),
      false,
    );
    const p = inpatient?.patient ?? source?.patient;
    const doctor = inpatient?.doctor ?? source?.doctor;
    const sale = await Sale.create({
      org,
      saleNo: await documentNo(org, "sale", "PH"),
      ...(p ? { patient: p._id } : {}),
      customerName: p?.name ?? "Walk-in Demo",
      customerPhone: p?.phone ?? "",
      prescriberName: doctor?.name ?? "",
      prescriberAddress: doctor ? "Demo Hospital, Sector 00" : "",
      ...(inpatient ? { admission: inpatient._id } : source ? { consultation: source.consultation } : {}),
      lines,
      totalPaise: saleTotal(lines, Boolean(inpatient)),
      requestKey: key(),
      by: by("pharmacist"),
    });
    const done = await finishSale(sale._id, org);
    const when = !inpatient && i < 20 ? momentOf(past[past.length - 1 - i * 3].date, "13:30") : ago(100 - i * 3);
    if (done.bill) {
      await recordPayment({ org, kind: "payment", bill: done.bill, ...(p ? { patient: p._id } : {}), patientName: done.customerName, mode: at(MODES, i), amountPaise: done.totalPaise, reference: "", requestKey: key(), by: by("pharmacist") });
      await backdate(done.bill, when);
    }
    await Sale.collection.updateOne({ _id: sale._id, org }, { $set: { createdAt: when } });
    await StockMove.collection.updateMany({ org, reference: done.saleNo }, { $set: { createdAt: when } });

    // One return today, with the money given back.
    if (i === 24) {
      const line = done.lines[0];
      await returnSale(org, sale._id, { lines: [{ line: line._id, units: line.units, restock: true }], reason: "Demo: bought by mistake", requestKey: key(), by: by("pharmacist") });
      const bill = await Bill.findOne({ _id: done.bill, org }).lean();
      if (bill && bill.balancePaise < 0) await recordPayment({ org, kind: "refund", bill: bill._id, patientName: done.customerName, mode: "cash", amountPaise: -bill.balancePaise, reference: "", reason: "Medicine returned", requestKey: key(), by: by("billing") });
    }
  }

  await AccessEntry.insertMany(
    inHospital.slice(0, 4).map((a, i) => ({ org, user: by("doctor")._id, userName: by("doctor").name, roleName: "Doctor", patient: a.patient._id, view: "admission" as const, reason: i === 3 ? "Demo: asked for a second opinion" : "", bucket: Math.floor(NOW / 300_000) })),
  );

  await checkTotals(org);
  console.log("Demo hospital is ready. Sign in with the password in DEMO_PASSWORD:");
  for (const [role] of LOGINS) console.log(`  ${users.get(role)!.email}`);
}

/** Every bill must add up, and the money taken must match the bills and deposits. */
async function checkTotals(org: Types.ObjectId) {
  const [bills, payments, admissions] = await Promise.all([Bill.find({ org }).lean(), Payment.find({ org, status: "posted" }).lean(), Admission.find({ org }).select("depositPaise").lean()]);
  for (const b of bills) {
    const lines = sum(b.lines, (l) => l.totalPaise) + b.roundOffPaise;
    const balance = b.totalPaise - b.creditedPaise - (b.paidPaise - b.refundedPaise);
    if (lines !== b.totalPaise || balance !== b.balancePaise || b.taxablePaise + b.cgstPaise + b.sgstPaise + b.roundOffPaise !== b.totalPaise) throw new Error(`Demo bill ${b.billNo} does not add up`);
  }
  const collected = sum(payments, (p) => (p.kind === "refund" ? -p.amountPaise : p.amountPaise));
  const held = sum(bills, (b) => b.paidPaise - b.refundedPaise) + sum(admissions, (a) => a.depositPaise);
  if (collected !== held) throw new Error("Demo payments do not match the bills");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
