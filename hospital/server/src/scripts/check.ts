import "dotenv/config";
import crypto from "crypto";
import mongoose, { Types } from "mongoose";
import { OWNER_KEY } from "../config/actions";
import AccessEntry from "../models/accessEntry.model";
import Admission from "../models/admission.model";
import Appointment from "../models/appointment.model";
import Batch from "../models/batch.model";
import Bed from "../models/bed.model";
import Bill from "../models/bill.model";
import Charge from "../models/charge.model";
import "../models/consultation.model";
import "../models/labTest.model";
import "../models/medicationOrder.model";
import "../models/medicine.model";
import "../models/progressNote.model";
import "../models/purchase.model";
import "../models/role.model";
import "../models/rxTemplate.model";
import "../models/service.model";
import "../models/supplier.model";
import "../models/vitals.model";
import "../models/ward.model";
import Dose from "../models/dose.model";
import LabOrder from "../models/labOrder.model";
import Notification from "../models/notification.model";
import Org from "../models/org.model";
import Patient from "../models/patient.model";
import Payment from "../models/payment.model";
import Sale from "../models/sale.model";
import StockMove from "../models/stockMove.model";
import User from "../models/user.model";
import { ensureRoles } from "../services/role.service";
import { momentOf } from "../utils/input";
import { addDays, today } from "../utils/time";

/**
 * Live checks against a running server on a throwaway database.
 *
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_hospital_review PORT=5203
 *   1. npx tsx src/scripts/demo.ts    2. npx tsx src/index.ts    3. npx tsx src/scripts/check.ts
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Reply = { status: number; data: Json; message: string; raw: string };

const uri = process.env.MONGODB_URI ?? "";
const { hostname, pathname } = new URL(uri || "none:");
if (!["127.0.0.1", "localhost"].includes(hostname) || !pathname.endsWith("_review")) {
  console.error("This check only runs on a local database whose name ends in _review");
  process.exit(1);
}
const BASE = `http://127.0.0.1:${process.env.PORT}`;
const RUN = crypto.randomBytes(3).toString("hex");
const DAY = today();
const uuid = () => crypto.randomUUID();
const newId = () => String(new Types.ObjectId());

let passed = 0;
const failures: string[] = [];
function check(name: string, good: unknown, detail: unknown = "") {
  if (good) {
    passed++;
    console.log(`  ok    ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail === "" ? "" : `  [${typeof detail === "string" ? detail : JSON.stringify(detail)}]`.slice(0, 600)}`);
  }
}
const expect = (name: string, reply: Reply, status: number | number[], words?: RegExp) =>
  check(name, [status].flat().includes(reply.status) && (!words || words.test(reply.message)), `${reply.status} ${reply.message}`);
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

async function call(token: string, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    // Another address each time, so the limit per address does not stop the check. It never looks like a marked reading.
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Forwarded-For": Array.from(crypto.randomBytes(4), (b) => 100 + (b % 99)).join(".") },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  const raw = await res.text();
  const json: Json = (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  })();
  return { status: res.status, data: json.data, message: json.message ?? "", raw };
}
const client = (token: string) => ({
  token,
  get: (path: string) => call(token, "GET", path),
  post: (path: string, body: object = {}) => call(token, "POST", path, body),
  /** With a request key of its own. */
  make: (path: string, body: object = {}) => call(token, "POST", path, { requestKey: uuid(), ...body }),
  patch: (path: string, body: object) => call(token, "PATCH", path, body),
});
type Client = ReturnType<typeof client>;

async function must(what: string, reply: Promise<Reply>): Promise<Json> {
  const r = await reply;
  if (r.status >= 300) throw new Error(`Setup failed, ${what}: ${r.status} ${r.message}`);
  return r.data;
}

/** Runs jobs a few at a time. */
async function pool<T>(items: T[], work: (item: T) => Promise<void>, size = 25) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item); }));
}

const password = process.env.DEMO_PASSWORD ?? "";
async function signIn(email: string): Promise<Client> {
  const r = await call("", "POST", "/auth/login", { identifier: email, password });
  if (r.status !== 200) throw new Error(`Could not sign in as ${email}: ${r.message}. Load the demo data and start the server on the same database first.`);
  return client(r.data.accessToken);
}
const letters = () => Array.from(crypto.randomBytes(3), (b) => String.fromCharCode(65 + (b % 26))).join("");
const doctorBody = (name: string, extra: object = {}) => ({
  name, regNo: `CHECK-${RUN}`, regCouncil: "Check Council", tokenCode: letters(), opdFeePaise: 50_000, followUpFeePaise: 30_000, slotMinutes: 10,
  schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: "00:00", to: "23:50" })), ...extra,
});
let phones = 7_000_000_000 + crypto.randomInt(900_000_000);
let named = 0;
/** Letters only, because digits are not part of the name key. */
const uniqueName = () => `Check ${[...`${RUN}${++named}`].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("")}`;
const newPatient = (desk: Client, extra: object = {}) => must("patient", desk.make("/patients", { name: uniqueName(), sex: "male", ageYears: 40, phone: String(++phones), ...extra }));
const walkIn = (desk: Client, patient: string, doctor: string, extra: object = {}) => desk.make("/appointments", { patient, doctor, walkIn: true, ...extra });
const rx = (extra: object = {}) => ({ name: "Check tablet", dose: "1 tablet", frequency: "1-0-1", route: "oral", form: "tablet", durationDays: 3, ...extra });

async function main() {
  await mongoose.connect(uri);

  /* ---------- Two hospitals ---------- */

  const orgA = await Org.findOne({ slug: "demo-hospital" }).lean();
  if (!orgA) throw new Error("Load the demo data first");
  const [rolesA, orgB] = await Promise.all([ensureRoles(orgA._id), Org.create({ name: `Check Hospital ${RUN}`, slug: `check-${RUN}`, gstin: "CHECKGSTIN" })]);
  const rolesB = await ensureRoles(orgB._id);
  const login = async (org: Types.ObjectId, role: Types.ObjectId, name: string) => {
    const email = `${name}-${RUN}@check.demo`;
    const user = await User.create({ org, name: `${name} ${RUN}`, email, password, role });
    return { id: String(user._id), email };
  };
  const [docUserA, docUserB, nurse2User, ownerBUser] = await Promise.all([
    login(orgA._id, rolesA.doctor._id, "doca"), login(orgA._id, rolesA.doctor._id, "docb"), login(orgA._id, rolesA.nurse._id, "nurse2"), login(orgB._id, rolesB[OWNER_KEY]._id, "ownerb"),
  ]);
  // Known only to the check's own login, so this also proves the server uses the review database.
  const ownerB = await signIn(ownerBUser.email);
  const names = ["owner", "admin", "doctor", "nurse", "reception", "billing", "pharmacist", "lab", "pathologist"] as const;
  const signed = await Promise.all(names.map((n) => signIn(`${n}@hospital.demo`)));
  const as = Object.fromEntries(names.map((n, i) => [n, signed[i]])) as Record<(typeof names)[number], Client>;
  const [docA, docB, nurse2] = await Promise.all([docUserA, docUserB, nurse2User].map((u) => signIn(u.email)));

  const { owner, reception, nurse, lab, pathologist } = as;
  const doctorA = await must("doctor", owner.post("/doctors", doctorBody("Dr. Check A", { user: docUserA.id })));
  const doctorB = await must("doctor", owner.post("/doctors", doctorBody("Dr. Check B", { user: docUserB.id })));
  const ward = await must("ward", owner.post("/wards", { name: `Check ward ${RUN}`, type: "private", ratePaise: 650_000 }));
  const beds: Json[] = await must("beds", owner.post(`/wards/${ward._id}/beds`, { labels: Array.from({ length: 14 }, (_, i) => `C${i + 1}`) }));
  const allergen = await must("medicine", owner.post("/medicines", { name: `Checkcillin ${RUN}`, generic: "Check generic", form: "tablet", unitsPerPack: 10, allergyGroups: ["penicillin"] }));
  const labTest = await must("lab test", owner.post("/lab-tests", {
    name: `Check test ${RUN}`, code: `CK${RUN}`, pricePaise: 20_000,
    parameters: [{ name: "Alpha", kind: "number", ranges: [{ sex: "any", ageFromDays: 0, ageToDays: 55_000, low: 10, high: 20, criticalLow: 5, criticalHigh: 30 }] }, { name: "Beta", kind: "choice", choices: ["Yes", "No"] }],
  }));
  const doctorOfB = await must("doctor", ownerB.post("/doctors", doctorBody("Dr. Check C", { user: ownerBUser.id })));

  const admit = (desk: Client, patient: string, doctor: string, bed: string, extra: object = {}) => desk.make("/admissions", { patient, doctor, bed, reason: "Check stay", attendant: {}, ...extra });

  /* ---------- 1. Access ---------- */

  async function access() {
    /** What section 2 of the contract gives each role, written out again on purpose. */
    const MATRIX: Record<string, [string, string, string, string, string, string, string, string]> = {
      patients: ["CRU", "R", "R", "CRU", "R", "R", "R", "R"], clinical: ["", "RU", "RU", "", "", "", "", ""], "all-patients": ["", "", "", "", "", "", "", ""],
      doctors: ["CRU", "R", "R", "R", "R", "R", "R", "R"], appointments: ["CRU", "RU", "R", "CRU", "R", "", "", ""], vitals: ["", "CRU", "CRU", "", "", "", "", ""],
      consultations: ["", "CRU", "R", "", "", "R", "", ""], admissions: ["CRU", "CRU", "R", "CRU", "R", "R", "", ""], beds: ["CRUD", "R", "RU", "RU", "R", "", "", ""],
      "medication-orders": ["", "CRU", "R", "", "", "R", "", ""], doses: ["", "R", "CRU", "", "", "", "", ""], notes: ["", "CR", "CR", "", "", "", "", ""],
      discharge: ["", "CRU", "R", "", "", "", "", ""], "lab-orders": ["R", "CRU", "RU", "CRU", "R", "", "CRU", "R"], "lab-results": ["", "R", "R", "", "", "", "CRU", "CRU"],
      "lab-verify": ["", "", "", "", "", "", "", "U"], "lab-tests": ["CRU", "R", "R", "R", "R", "", "RU", "CRU"], medicines: ["CRU", "R", "R", "", "", "CRU", "", ""],
      purchases: ["CR", "", "", "", "", "CRU", "", ""], sales: ["R", "", "", "", "R", "CRU", "", ""], charges: ["CRUD", "CR", "CR", "CR", "CRUD", "R", "", ""],
      bills: ["CRU", "", "", "CR", "CRU", "CR", "", ""], payments: ["CR", "", "", "CR", "CR", "CR", "", ""], refunds: ["C", "", "", "", "C", "", "", ""],
      services: ["CRU", "R", "R", "R", "R", "", "R", ""], reports: ["R", "", "", "", "R", "", "", ""], "stock-reports": ["R", "", "", "", "", "R", "", ""],
      "access-log": ["R", "", "", "", "", "", "", ""], users: ["CRUD", "", "", "", "", "", "", ""], roles: ["CRUD", "", "", "", "", "", "", ""], settings: ["CRUD", "", "", "", "", "", "", ""], activity: ["CRUD", "", "", "", "", "", "", ""],
    };
    const ROLES = ["admin", "doctor", "nurse", "reception", "billing", "pharmacist", "lab", "pathologist"] as const;
    const x = newId();
    /** Several needs: all of them. "a|b": either one. */
    const ROUTES: [string, string, ...string[]][] = [
      ["GET", "/home/doctor", "consultations:R"], ["GET", "/home/nurse", "doses:R"], ["GET", "/home/reception", "appointments:C"], ["GET", "/home/billing", "bills:R"], ["GET", "/home/pharmacy", "sales:C"], ["GET", "/home/lab", "lab-results:R"], ["GET", "/home/admin", "reports:R"],
      ["GET", "/doctors", "doctors:R"], ["GET", `/doctors/${x}`, "doctors:R"], ["POST", "/doctors", "doctors:C"], ["PATCH", `/doctors/${x}`, "doctors:U"], ["PUT", `/doctors/${x}/leaves`, "doctors:U"], ["GET", `/doctors/${x}/slots`, "appointments:R"],
      ["GET", "/services", "services:R"], ["POST", "/services", "services:C"], ["PATCH", `/services/${x}`, "services:U"], ["GET", "/wards", "beds:R"], ["POST", "/wards", "beds:C"], ["PATCH", `/wards/${x}`, "beds:U", "settings:U"], ["POST", `/wards/${x}/beds`, "beds:C"], ["GET", "/beds/board", "beds:R"], ["PATCH", `/beds/${x}`, "beds:U"], ["DELETE", `/beds/${x}`, "beds:D"],
      ["GET", "/patients", "patients:R"], ["GET", "/patients/duplicates", "patients:C"], ["POST", "/patients", "patients:C"], ["GET", `/patients/${x}`, "patients:R", "appointments:C|bills:R"], ["PATCH", `/patients/${x}`, "patients:U"], ["PATCH", `/patients/${x}/allergies`, "clinical:U"], ["PATCH", `/patients/${x}/conditions`, "clinical:U"], ["GET", `/patients/${x}/chart`, "clinical:R"], ["POST", `/patients/${x}/access`, "clinical:R"],
      ["GET", "/appointments", "appointments:R"], ["GET", `/appointments/${x}`, "appointments:R"], ["POST", "/appointments", "appointments:C"], ["PATCH", `/appointments/${x}`, "appointments:U"], ["POST", `/appointments/${x}/move`, "appointments:U"], ["GET", "/queue", "appointments:R"], ["GET", "/follow-ups", "appointments:C"], ["POST", `/follow-ups/${x}/remind`, "appointments:C"],
      ["POST", "/vitals", "vitals:C"], ["POST", `/vitals/${x}/void`, "vitals:U"], ["GET", `/appointments/${x}/consult`, "consultations:R", "clinical:R"], ["PATCH", `/consultations/${x}`, "consultations:U"], ["POST", `/consultations/${x}/sign`, "consultations:U"], ["POST", `/consultations/${x}/addenda`, "consultations:U"], ["GET", `/consultations/${x}/print`, "consultations:R"], ["POST", "/allergy-check", "consultations:C|medication-orders:C"], ["GET", "/rx-templates", "consultations:C"], ["POST", "/rx-templates", "consultations:C"], ["PATCH", `/rx-templates/${x}`, "consultations:C"], ["DELETE", `/rx-templates/${x}`, "consultations:C"],
      ["GET", "/admissions", "admissions:R"], ["POST", "/admissions", "admissions:C"], ["GET", `/admissions/${x}`, "admissions:R"], ["PATCH", `/admissions/${x}`, "admissions:U"], ["POST", `/admissions/${x}/transfer`, "admissions:U"], ["POST", `/admissions/${x}/leave`, "admissions:U"], ["GET", `/admissions/${x}/bedside`, "clinical:R"], ["GET", "/rounds", "clinical:R"], ["POST", `/admissions/${x}/notes`, "notes:C"], ["POST", `/notes/${x}/addenda`, "notes:C"],
      ["GET", `/admissions/${x}/medication-orders`, "medication-orders:R"], ["POST", `/admissions/${x}/medication-orders`, "medication-orders:C"], ["POST", `/medication-orders/${x}/stop`, "medication-orders:U"], ["POST", `/medication-orders/${x}/doses`, "doses:C"], ["POST", `/doses/${x}/void`, "doses:U"], ["GET", `/admissions/${x}/discharge`, "discharge:R"], ["PATCH", `/admissions/${x}/discharge`, "discharge:U"], ["POST", `/admissions/${x}/discharge/sign`, "discharge:U"], ["POST", `/admissions/${x}/discharge/addenda`, "discharge:U"], ["GET", `/admissions/${x}/discharge/print`, "discharge:R"],
      ["GET", "/lab-tests", "lab-tests:R"], ["GET", "/lab-tests/search", "lab-tests:R"], ["GET", `/lab-tests/${x}`, "lab-tests:R"], ["POST", "/lab-tests", "lab-tests:C"], ["PATCH", `/lab-tests/${x}`, "lab-tests:U"], ["GET", "/lab-orders", "lab-orders:R"], ["POST", "/lab-orders", "lab-orders:C"], ["GET", `/lab-orders/${x}`, "lab-results:R"], ["POST", `/lab-orders/${x}/collect`, "lab-orders:U"], ["PATCH", `/lab-orders/${x}/results`, "lab-results:U"], ["POST", `/lab-orders/${x}/verify`, "lab-verify:U"], ["POST", `/lab-orders/${x}/revise`, "lab-verify:U"], ["POST", `/lab-orders/${x}/cancel`, "lab-orders:U"], ["POST", `/lab-orders/${x}/seen`, "lab-results:R"], ["GET", `/lab-orders/${x}/print`, "lab-results:R"],
      ["GET", "/medicines", "medicines:R"], ["GET", "/medicines/search?q=ab", "medicines:R"], ["GET", `/medicines/${x}`, "medicines:R", "purchases:R"], ["POST", "/medicines", "medicines:C"], ["PATCH", `/medicines/${x}`, "medicines:U"], ["POST", `/batches/${x}/adjust`, "medicines:U"], ["GET", "/suppliers", "purchases:R"], ["POST", "/suppliers", "purchases:C"], ["PATCH", `/suppliers/${x}`, "purchases:U"], ["GET", "/purchases", "purchases:R"], ["GET", `/purchases/${x}`, "purchases:R"], ["POST", "/purchases", "purchases:C"], ["GET", "/prescriptions/to-dispense", "sales:C"], ["GET", "/sales", "sales:R"], ["GET", `/sales/${x}`, "sales:R"], ["POST", "/sales", "sales:C"], ["POST", `/sales/${x}/return`, "sales:U"],
      ["GET", `/charges?patient=${x}`, "charges:R"], ["POST", "/charges", "charges:C"], ["POST", `/charges/${x}/cancel`, "charges:D"], ["GET", "/bills", "bills:R"], ["GET", `/bills/${x}`, "bills:R"], ["GET", `/bills/${x}/print`, "bills:R"], ["POST", "/bills", "bills:C"], ["GET", `/admissions/${x}/running-bill`, "bills:R|admissions:C"], ["POST", `/admissions/${x}/final-bill`, "bills:C", "bills:U"], ["POST", `/bills/${x}/credit`, "bills:U"], ["POST", `/bills/${x}/cancel`, "bills:U"], ["GET", "/payments", "payments:R"], ["GET", `/payments/${x}/print`, "payments:R"], ["POST", "/payments", "payments:C"], ["POST", "/refunds", "refunds:C"],
      ["GET", "/reports/collections", "reports:R|payments:R"], ["GET", "/reports/revenue", "reports:R"], ["GET", "/reports/opd", "reports:R"], ["GET", "/reports/occupancy", "reports:R"], ["GET", "/reports/stock", "stock-reports:R"], ["GET", "/reports/h1", "stock-reports:R"], ["GET", "/access-log", "access-log:R"],
      ["GET", "/users", "users:R"], ["POST", "/users", "users:C"], ["PATCH", `/users/${x}`, "users:U"], ["GET", "/roles", "roles:R"], ["POST", "/roles", "roles:C"], ["PATCH", `/roles/${x}`, "roles:U"], ["DELETE", `/roles/${x}`, "roles:D"], ["GET", "/org", "settings:R"], ["GET", "/activity", "activity:R"], ["GET", "/login-history", "activity:R"], ["GET", "/messages", "activity:R"],
    ];
    const holds = (role: number, need: string) => need.split("|").some((one) => { const [resource, action] = one.split(":"); return MATRIX[resource][role].includes(action); });
    const wrong: string[] = [];
    const broken: string[] = [];
    await pool(ROLES.flatMap((role, i) => ROUTES.map((route) => ({ role, i, route }))), async ({ role, i, route: [method, path, ...needs] }) => {
      const r = await call(as[role].token, method, path, method === "GET" ? undefined : {});
      const allowed = needs.every((need) => holds(i, need));
      const refused = r.status === 403 && /^You do not have access to this/.test(r.message);
      if (allowed === refused || (!allowed && r.status !== 403)) wrong.push(`${role} ${method} ${path}: ${r.status}`);
      if (r.status >= 500) broken.push(`${role} ${method} ${path}`);
    });
    same(`access table: ${ROLES.length} roles against ${ROUTES.length} endpoints`, wrong, []);
    same("no server error for an empty body or an unknown id", broken, []);
    const anon = await Promise.all(ROUTES.map(([method, path]) => call("", method, path, method === "GET" ? undefined : {})));
    check("every endpoint needs a login", anon.every((r) => r.status === 401));
  }

  /** One patient whose clinical text is marked, so it can be looked for in every other role's answers. */
  async function clinicalText() {
    const mark = (field: string) => `ZQ${field}${RUN}`;
    const p = await newPatient(reception);
    const visit = await must("visit", walkIn(reception, p._id, doctorA._id));
    await must("allergies", docA.patch(`/patients/${p._id}/allergies`, { allergyStatus: "listed", allergies: [{ substance: mark("allergy") }] }));
    await must("conditions", docA.patch(`/patients/${p._id}/conditions`, { conditions: [mark("condition")] }));
    await must("vitals", nurse.make("/vitals", { patient: p._id, appointment: visit._id, tempF: 99.7, note: mark("vitals") }));
    await must("call", docA.post(`/appointments/${visit._id}/move`, { move: "call" }));
    const consult = await must("consult", docA.get(`/appointments/${visit._id}/consult`));
    const id = consult.consultation._id;
    const saved = await must("save", docA.patch(`/consultations/${id}`, {
      version: consult.consultation.version, complaint: mark("complaint"), history: mark("history"), examination: mark("exam"), privateNote: mark("private"), diagnoses: [mark("diagnosis")], advice: "Drink water", items: [rx()], followUpOn: addDays(DAY, 1),
    }));
    await must("sign", docA.post(`/consultations/${id}/sign`, { version: saved.version }));
    const stay = await must("admission", admit(docA, p._id, doctorA._id, beds[0]._id, { provisionalDiagnosis: mark("provisional") }));
    await must("note", docA.make(`/admissions/${stay._id}/notes`, { text: mark("note") }));
    const summary = await must("summary", docA.get(`/admissions/${stay._id}/discharge`));
    const written = await must("summary", docA.patch(`/admissions/${stay._id}/discharge`, { version: summary.version, finalDiagnosis: mark("final"), hospitalCourse: mark("course") }));
    const order = await must("lab order", docA.make("/lab-orders", { patient: p._id, admission: stay._id, tests: [labTest._id], clinicalNote: mark("labnote") }));
    const collected = await must("collect", lab.post(`/lab-orders/${order._id}/collect`));
    const resulted = await must("results", lab.patch(`/lab-orders/${order._id}/results`, { version: collected.version, final: true, comment: mark("labcomment"), results: [{ test: labTest._id, key: "alpha", value: "17.31" }, { test: labTest._id, key: "beta", value: "Yes" }] }));
    await must("verify", pathologist.post(`/lab-orders/${order._id}/verify`, { version: resulted.version }));
    await must("discharge sign", docA.post(`/admissions/${stay._id}/discharge/sign`, { version: written.version }));
    const pending = await must("lab order", docA.make("/lab-orders", { patient: p._id, tests: [labTest._id], clinicalNote: mark("labnote") }));
    await must("collect", lab.post(`/lab-orders/${pending._id}/collect`));
    const service = (await must("services", owner.get("/services"))).items[0];
    await must("charge", nurse.make("/charges", { patient: p._id, admission: stay._id, service: service._id, qty: 1 }));
    const counter = await must("bill", reception.make("/bills", { patient: p._id, charges: [], services: [{ service: service._id, qty: 1 }], payment: { mode: "cash", amountPaise: service.pricePaise } }));

    const ids = { p: p._id, visit: visit._id, id, stay: stay._id, order: order._id, bill: counter._id, pay: counter.payments[0]._id };
    const PATHS = [
      "/home/reception", "/home/billing", "/home/pharmacy", "/home/lab", "/home/admin", "/home/doctor", "/home/nurse", "/doctors", "/services", "/wards", "/beds/board", `/patients?q=${p.uhid}`, "/patients?limit=100", `/patients/duplicates?name=${encodeURIComponent(p.name)}&phone=${encodeURIComponent(p.phone)}&ageYears=40`, `/patients/${ids.p}`, `/patients/${ids.p}/chart`,
      "/appointments?limit=100", `/appointments/${ids.visit}`, `/appointments/${ids.visit}/consult`, "/queue", `/follow-ups?from=${DAY}&to=${addDays(DAY, 2)}`, `/consultations/${ids.id}/print`, "/admissions?limit=100", `/admissions/${ids.stay}`, `/admissions/${ids.stay}/bedside`, "/rounds", `/admissions/${ids.stay}/medication-orders`, `/admissions/${ids.stay}/discharge`, `/admissions/${ids.stay}/discharge/print`,
      "/lab-orders?limit=100", `/lab-orders?patient=${ids.p}`, "/lab-orders?unseen=true", `/lab-orders/${ids.order}`, `/lab-orders/${ids.order}/print`, "/prescriptions/to-dispense", `/prescriptions/to-dispense?q=${p.uhid}`, "/sales", `/charges?patient=${ids.p}`, "/bills", `/bills/${ids.bill}`, `/bills/${ids.bill}/print`, `/admissions/${ids.stay}/running-bill`, "/payments", `/payments/${ids.pay}/print`,
      "/reports/collections", "/reports/revenue", "/reports/opd", "/reports/occupancy", "/reports/stock", "/reports/h1", `/access-log?patient=${ids.p}`, "/activity?limit=100", "/messages", "/notifications", "/org", "/auth/me",
    ];
    const fields = ["complaint", "history", "exam", "private", "diagnosis", "allergy", "condition", "vitals", "provisional", "note", "final", "course", "labnote", "labcomment"];
    const values = [...fields.map((f) => [f, mark(f)]), ["temperature", "99.7"], ["lab value", "17.31"]];
    // The pharmacist checks allergies while selling, and the lab reads its own orders. Nothing else is open to them.
    const MAY: Record<string, string[]> = { pharmacist: ["allergy"], lab: ["labnote", "labcomment", "lab value"], pathologist: ["labnote", "labcomment", "lab value"] };
    for (const role of ["reception", "billing", "admin", "pharmacist", "lab", "pathologist"] as const) {
      const leaks: string[] = [];
      let opened = 0;
      await pool(PATHS, async (path) => {
        const { raw, status } = await as[role].get(path);
        if (status === 200) opened++;
        for (const [field, value] of values) if (raw.includes(value) && !MAY[role]?.includes(field)) leaks.push(`${field} in ${path}`);
      });
      check(`${role} gets no clinical text from ${opened} readable pages`, !leaks.length && opened > 4, leaks);
    }
    const mine = await docA.get(`/patients/${ids.p}/chart`);
    check("the treating doctor does see it", ["complaint", "diagnosis", "vitals", "final"].every((f) => mine.raw.includes(mark(f))));
    const other = await owner.get(`/consultations/${ids.id}/print`);
    check("the private note is never printed or shown to others", !other.raw.includes(mark("private")) && !(await nurse.get(`/patients/${ids.p}/chart`)).raw.includes(mark("private")));

    /* Scope */
    const denied = /You have not treated this patient/;
    for (const path of [`/patients/${ids.p}/chart`, `/admissions/${ids.stay}`, `/admissions/${ids.stay}/bedside`, `/admissions/${ids.stay}/medication-orders`, `/admissions/${ids.stay}/discharge`, `/admissions/${ids.stay}/discharge/print`, `/lab-orders/${ids.order}`, `/lab-orders/${ids.order}/print`, `/consultations/${ids.id}/print`, `/charges?patient=${ids.p}`, `/lab-orders?patient=${ids.p}`])
      expect(`another doctor is refused ${path.replace(/[a-f\d]{24}/, ":id")}`, await docB.get(path), 403, denied);
    expect("another doctor cannot open the consultation", await docB.get(`/appointments/${ids.visit}/consult`), 403);
    expect("another doctor cannot open the visit", await docB.get(`/appointments/${ids.visit}`), 403);
    expect("another doctor cannot write vitals", await docB.make("/vitals", { patient: ids.p, pulse: 80 }), 403, denied);
    expect("another doctor cannot order a test", await docB.make("/lab-orders", { patient: ids.p, tests: [labTest._id] }), 403, denied);
    expect("another doctor cannot order a medicine", await docB.make(`/admissions/${ids.stay}/medication-orders`, { ...rx(), times: ["08:00"] }), 403);
    expect("another doctor cannot move the patient", await docB.post(`/admissions/${ids.stay}/transfer`, { bed: beds[1]._id, reason: "x" }), 403);
    expect("another doctor cannot call this queue", await docB.post(`/queue/${doctorA._id}/next`), 403);
    for (const path of ["/appointments?limit=100", "/admissions?limit=100", "/lab-orders?limit=100", "/lab-orders?unseen=true", "/patients?limit=100", "/rounds", "/queue", "/home/doctor", "/home/nurse?ward=all", "/home/lab"])
      check(`another doctor's ${path} leaves this patient out`, !(await docB.get(path)).raw.includes(ids.p));
    const found = (await docB.get(`/patients?q=${p.uhid}`)).data.items[0];
    check("a search shows an outside patient masked", found.restricted && found.phone === `XXXXXX${p.phone.slice(-4)}` && found.allergyStatus === null && !found.allergies.length, found);

    expect("a short reason is refused", await docB.post(`/patients/${ids.p}/access`, { reason: "abc" }), 400);
    expect("a reason opens the chart", await docB.post(`/patients/${ids.p}/access`, { reason: `Second opinion ${RUN}` }), 201);
    expect("the chart is then open", await docB.get(`/patients/${ids.p}/chart`), 200);
    const row = (await as.admin.get(`/access-log?patient=${ids.p}&withReason=true`)).data.items[0];
    check("the reason is in the access log", row?.reason === `Second opinion ${RUN}` && row.view === "chart", row);

    // Nurses: today, in a bed, or left within a day.
    const old = await newPatient(reception);
    const yesterday = addDays(DAY, -1);
    const oldVisit = await Appointment.create({ org: orgA!._id, patient: old._id, doctor: doctorA._id, date: yesterday, status: "done", walkIn: true, tokenNo: 9000 + crypto.randomInt(900_000), trackCode: crypto.randomBytes(17).toString("base64url").slice(0, 22), by: { _id: new Types.ObjectId(docUserA.id), name: "Check" } });
    expect("a nurse is refused a patient of an earlier day", await nurse.get(`/patients/${old._id}/chart`), 403, denied);
    check("a nurse does not see earlier days in the visit list", !(await nurse.get(`/appointments?from=${yesterday}&to=${DAY}&limit=100&doctor=${doctorA._id}`)).raw.includes(old._id));
    expect("a nurse cannot open the visit of an earlier day", await nurse.get(`/appointments/${oldVisit._id}`), 403);
    check("a nurse does not see earlier days in the queue", !(await nurse.get(`/queue?date=${yesterday}&doctor=${doctorA._id}`)).raw.includes(old._id));
    expect("the doctor who saw the patient may open the chart", await docA.get(`/patients/${old._id}/chart`), 200);

    /* Access log */
    const fresh = await newPatient(reception);
    await must("visit", walkIn(reception, fresh._id, doctorA._id));
    const before = await AccessEntry.countDocuments({ patient: ids.p, user: new Types.ObjectId(docUserA.id) });
    for (const path of [`/patients/${ids.p}/chart`, `/appointments/${ids.visit}/consult`, `/admissions/${ids.stay}/bedside`, `/lab-orders/${ids.order}`, `/admissions/${ids.stay}/discharge`, `/consultations/${ids.id}/print`]) await docA.get(path);
    await Promise.all([docA.get(`/patients/${fresh._id}/chart`), docA.get(`/patients/${fresh._id}/chart`), owner.get(`/patients/${fresh._id}/chart`)]);
    const views = (await AccessEntry.distinct("view", { patient: ids.p, user: new Types.ObjectId(docUserA.id) })).sort();
    same("each kind of opening is logged", views, ["admission", "chart", "consultation", "discharge", "lab", "print"]);
    check("a repeat within minutes is one row", (await AccessEntry.countDocuments({ patient: fresh._id, user: new Types.ObjectId(docUserA.id) })) === 1 && before > 0);
    check("the owner is logged too", await AccessEntry.exists({ patient: fresh._id, userName: "Owner Demo" }));
    await docB.get(`/patients/${fresh._id}/chart`);
    check("a refused opening writes nothing", !(await AccessEntry.exists({ patient: fresh._id, user: new Types.ObjectId(docUserB.id) })));

    /* Money other people took */
    const [takenByBilling, forReception] = await Promise.all([as.billing.get("/home/billing"), reception.get("/home/billing")]);
    const own = (await reception.get("/reports/collections")).data;
    same("the billing home shows a cashier only their own collection", forReception.data.collections.netPaise, own.netPaise);
    check("billing sees everyone's", takenByBilling.data.collections.byUser.length > 1);
  }

  async function publicPages() {
    const name = `Mister${RUN.replace(/\d/g, "x")} Hiddensurname${RUN.replace(/\d/g, "y")}`;
    const p = await newPatient(reception, { name });
    const visit = await must("visit", walkIn(reception, p._id, doctorB._id, { reason: `Secret${RUN}` }));
    const code = visit.trackPath.split("/").pop();
    const pub = (path: string) => call("", "GET", `/public${path}`);
    const page = await pub(`/token/${code}`);
    same("the token page has only the agreed fields", Object.keys(page.data).sort(), ["aboutMinutes", "ahead", "date", "doctorName", "firstName", "hospitalName", "hospitalPhone", "nowServing", "room", "slot", "status", "tokenLabel", "updatedAt"]);
    check("it hides surname, phone, id, reason and fee", ![name.split(" ")[1], p.phone.slice(-10), p.uhid, p._id, `Secret${RUN}`, "50000"].some((s) => page.raw.includes(s)), page.raw);
    for (const wrong of [`${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`, "x", visit._id, "%00", "..%2F..", "a".repeat(5000)]) expect(`a wrong code "${wrong.slice(0, 12)}" is not found`, await pub(`/token/${wrong}`), [400, 404]);
    await Appointment.updateOne({ _id: visit._id }, { date: addDays(DAY, -2) });
    expect("an old link is over", await pub(`/token/${code}`), 410, /over/);
    await Appointment.updateOne({ _id: visit._id }, { date: DAY });
    const board = await pub("/display/demo-hospital");
    check("the waiting-room screen has token numbers only", board.status === 200 && board.raw.includes(visit.tokenLabel) && !board.raw.includes(name.split(" ")[0]) && !board.raw.includes("patient"));
    expect("an unknown display is not found", await pub("/display/none"), 404);
  }

  /** Hospital B holds real ids of hospital A. */
  async function isolation() {
    const { orgId } = { orgId: orgA!._id };
    const one = async (model: mongoose.Model<Json>, filter: object = {}) => String((await model.findOne({ org: orgId, ...filter }).select("_id").lean() as Json)?._id);
    const M = mongoose.models;
    const [patient, visit, consultation, stay, order, dose, note, vitals, bill, payment, sale, medicine, batch, labOrder, test, service, bed, wardId, charge, purchase, supplier, user, role, template] = await Promise.all([
      one(Patient), one(Appointment), one(M.Consultation, { status: "signed" }), one(Admission, { status: "admitted" }), one(M.MedicationOrder), one(Dose), one(M.ProgressNote), one(M.Vitals), one(Bill), one(Payment), one(Sale), one(M.Medicine), one(Batch), one(LabOrder), one(M.LabTest), one(M.Service), one(Bed, { status: "free" }), one(M.Ward), one(Charge, { status: "open" }), one(M.Purchase), one(M.Supplier), one(User), one(M.Role, { key: "nurse" }), one(M.RxTemplate),
    ]);
    const reads = [`/doctors/${doctorA._id}`, `/doctors/${doctorA._id}/slots`, `/patients/${patient}`, `/patients/${patient}/chart`, `/appointments/${visit}`, `/appointments/${visit}/consult`, `/consultations/${consultation}/print`, `/admissions/${stay}`, `/admissions/${stay}/bedside`, `/admissions/${stay}/medication-orders`, `/admissions/${stay}/discharge`, `/admissions/${stay}/discharge/print`, `/admissions/${stay}/running-bill`, `/lab-orders/${labOrder}`, `/lab-orders/${labOrder}/print`, `/lab-tests/${test}`, `/medicines/${medicine}`, `/purchases/${purchase}`, `/sales/${sale}`, `/charges?patient=${patient}`, `/charges?admission=${stay}`, `/lab-orders?patient=${patient}`, `/bills/${bill}`, `/bills/${bill}/print`, `/payments/${payment}/print`];
    const bad: string[] = [];
    await pool(reads, async (path) => { const r = await ownerB.get(path); if (r.status !== 404) bad.push(`${path}: ${r.status}`); });
    same("another hospital's owner finds none of these records", bad, []);

    const why = { reason: "Check" };
    const k = () => ({ requestKey: uuid() });
    const writes: [string, string, object][] = [
      ["PATCH", `/doctors/${doctorA._id}`, { room: "X" }], ["PUT", `/doctors/${doctorA._id}/leaves`, { leaves: [] }], ["PATCH", `/services/${service}`, { pricePaise: 1 }], ["PATCH", `/wards/${wardId}`, { floor: "X" }], ["POST", `/wards/${wardId}/beds`, { labels: ["X"] }], ["PATCH", `/beds/${bed}`, { note: "X" }], ["DELETE", `/beds/${bed}`, {}],
      ["PATCH", `/patients/${patient}`, { city: "X" }], ["PATCH", `/patients/${patient}/allergies`, { allergyStatus: "none_known" }], ["PATCH", `/patients/${patient}/conditions`, { conditions: [] }], ["POST", `/patients/${patient}/access`, { reason: "Check check" }], ["PATCH", `/appointments/${visit}`, { reason: "X" }], ["POST", `/appointments/${visit}/move`, { move: "cancel", ...why }], ["POST", "/vitals", { ...k(), patient, pulse: 80 }], ["POST", `/vitals/${vitals}/void`, why],
      ["PATCH", `/consultations/${consultation}`, { version: 1 }], ["POST", `/consultations/${consultation}/sign`, { version: 1 }], ["POST", `/consultations/${consultation}/addenda`, { text: "X" }], ["PATCH", `/rx-templates/${template}`, { advice: "X" }], ["DELETE", `/rx-templates/${template}`, {}], ["PATCH", `/admissions/${stay}`, { coDoctors: [] }], ["POST", `/admissions/${stay}/transfer`, { bed, ...why }], ["POST", `/admissions/${stay}/leave`, {}], ["POST", `/admissions/${stay}/notes`, { ...k(), text: "X" }], ["POST", `/notes/${note}/addenda`, { text: "X" }], ["POST", `/admissions/${stay}/medication-orders`, { ...k(), ...rx(), times: ["08:00"] }], ["POST", `/medication-orders/${order}/stop`, why], ["POST", `/medication-orders/${order}/doses`, { date: DAY, time: "08:00", status: "given" }], ["POST", `/doses/${dose}/void`, why], ["PATCH", `/admissions/${stay}/discharge`, { version: 0 }], ["POST", `/admissions/${stay}/discharge/sign`, { version: 0 }],
      ["PATCH", `/lab-tests/${test}`, { pricePaise: 1 }], ["POST", `/lab-orders/${labOrder}/collect`, {}], ["PATCH", `/lab-orders/${labOrder}/results`, { version: 0 }], ["POST", `/lab-orders/${labOrder}/verify`, { version: 0 }], ["POST", `/lab-orders/${labOrder}/cancel`, why], ["POST", `/lab-orders/${labOrder}/seen`, {}], ["PATCH", `/medicines/${medicine}`, { rack: "X" }], ["POST", `/batches/${batch}/adjust`, { ...k(), units: 1, kind: "adjust", ...why }], ["PATCH", `/suppliers/${supplier}`, { address: "X" }], ["POST", `/sales/${sale}/return`, { ...k(), ...why, lines: [{ line: newId(), units: 1 }] }],
      ["POST", `/charges/${charge}/cancel`, why], ["POST", `/bills/${bill}/credit`, { ...k(), ...why, lines: [{ line: newId(), qty: 1 }] }], ["POST", `/bills/${bill}/cancel`, why], ["POST", `/admissions/${stay}/final-bill`, k()], ["POST", "/payments", { ...k(), bill, mode: "cash", amountPaise: 100 }], ["POST", "/payments", { ...k(), admission: stay, mode: "cash", amountPaise: 100 }], ["POST", "/refunds", { ...k(), admission: stay, mode: "cash", amountPaise: 100, ...why }], ["PATCH", `/users/${user}`, { name: "X" }], ["PATCH", `/roles/${role}`, { name: "X" }], ["DELETE", `/roles/${role}`, {}],
    ];
    await pool(writes, async ([method, path, body]) => { const r = await call(ownerB.token, method, path, body); if (r.status !== 404) bad.push(`${method} ${path}: ${r.status} ${r.message}`); });
    same(`nor can they change them (${writes.length} writes)`, bad, []);

    const mine = await newPatient(ownerB);
    const myWard = await must("ward", ownerB.post("/wards", { name: "Isolation", type: "general", ratePaise: 100 }));
    const [myBed] = await must("bed", ownerB.post(`/wards/${myWard._id}/beds`, { labels: ["1"] }));
    const crossed: [string, object][] = [
      ["/appointments", { ...k(), patient, doctor: doctorOfB._id, walkIn: true }], ["/appointments", { ...k(), patient: mine._id, doctor: doctorA._id, walkIn: true }], ["/admissions", { ...k(), patient, doctor: doctorOfB._id, bed: myBed._id, reason: "x" }], ["/admissions", { ...k(), patient: mine._id, doctor: doctorA._id, bed: myBed._id, reason: "x" }], ["/admissions", { ...k(), patient: mine._id, doctor: doctorOfB._id, bed, reason: "x" }], ["/admissions", { ...k(), patient: mine._id, doctor: doctorOfB._id, coDoctors: [doctorA._id], bed: myBed._id, reason: "x" }],
      ["/lab-orders", { ...k(), patient: mine._id, tests: [test] }], ["/charges", { ...k(), patient: mine._id, service, qty: 1 }], ["/bills", { ...k(), patient: mine._id, charges: [charge], services: [] }], ["/bills", { ...k(), patient: mine._id, charges: [], services: [{ service, qty: 1 }] }], ["/sales", { ...k(), customerName: "x", lines: [{ medicine, units: 1 }] }], ["/sales", { ...k(), consultation, lines: [{ medicine, units: 1 }] }], ["/purchases", { ...k(), supplier, invoiceNo: "1", invoiceOn: DAY, lines: [{ medicine, batchNo: "1", expiry: addDays(DAY, 400), packs: 1, packCostPaise: 1, packMrpPaise: 1 }] }],
      ["/rx-templates", { name: "x", items: [rx({ medicine })] }], ["/doctors", doctorBody("x", { user })], ["/wards", { name: "x2", type: "general", nurses: [user] }], ["/users", { name: "x", email: `x${RUN}@check.demo`, password: uuid(), role }], ["/allergy-check", { patient, items: [] }],
    ];
    await pool(crossed, async ([path, body]) => { const r = await ownerB.post(path, body); if (r.status < 400 || r.status >= 500) bad.push(`${path}: ${r.status}`); });
    same("records of two hospitals cannot be joined", bad, []);

    const lists = ["/doctors", "/services", "/wards", "/beds/board", "/patients", "/appointments", "/queue", "/admissions", "/rounds", "/lab-tests", "/lab-tests/search?q=c", "/lab-orders", "/medicines", "/medicines/search?q=am", "/suppliers", "/purchases", "/prescriptions/to-dispense", "/sales", "/bills", "/payments", "/reports/collections", "/reports/revenue", "/reports/opd", "/reports/occupancy", "/reports/stock", "/reports/h1", "/access-log", "/users", "/roles", "/activity", "/login-history", "/messages", "/notifications", "/home/doctor", "/home/nurse", "/home/reception", "/home/billing", "/home/pharmacy", "/home/lab", "/home/admin", "/follow-ups"];
    await pool(lists, async (path) => { const r = await ownerB.get(path); if (r.status !== 200 || /Demo (Hospital|Pharma)|\bDemo\b.*(Dr\.|Sample)|hospital\.demo/.test(r.raw)) bad.push(`${path}: ${r.status}`); });
    same(`${lists.length} lists show nothing of the other hospital`, bad, []);
  }

  /* ---------- 2. Clinical safety ---------- */

  async function prescriptions() {
    const p = await newPatient(reception);
    const visit = await must("visit", walkIn(reception, p._id, doctorB._id));
    const consult = async () => (await must("consult", docB.get(`/appointments/${visit._id}/consult`))).consultation;
    let c = await consult();
    const save = (body: object) => docB.patch(`/consultations/${c._id}`, { version: c.version, ...body });
    c = await must("save", save({ complaint: "Check", items: [rx({ medicine: allergen._id, name: allergen.name })] }));
    expect("an old version is refused", await docB.patch(`/consultations/${c._id}`, { version: 0, complaint: "Old" }), 409, /another device/);
    const sign = (extra: object = {}) => docB.post(`/consultations/${c._id}/sign`, { version: c.version, ...extra });
    expect("a waiting patient must be called before signing", await sign(), 409);
    await must("call", docB.post(`/appointments/${visit._id}/move`, { move: "call" }));
    expect("signing asks about allergies first", await sign(), 422, /Ask about allergies/);
    expect("listed allergies need an entry", await docB.patch(`/patients/${p._id}/allergies`, { allergyStatus: "listed", allergies: [] }), 400);
    await must("allergies", docB.patch(`/patients/${p._id}/allergies`, { allergyStatus: "listed", allergies: [{ substance: "Penicillin", severity: "severe" }] }));
    const warned = await docB.post("/allergy-check", { patient: p._id, items: [{ medicine: allergen._id, name: "Any" }, { name: "Water" }] });
    check("the check finds the allergy group", warned.data?.warnings.length === 1 && warned.data.warnings[0].substance === "Penicillin", warned.data);
    expect("an allergy conflict stops signing", await sign(), 422, /allergy warning/);
    expect("an empty reason does not pass", await sign({ allergyAck: { reason: "  " } }), 422);
    c = await must("save", save({ items: [rx({ dose: "" })] }));
    expect("a medicine without a dose cannot be signed", await sign(), 400);
    c = await must("save", save({ items: [rx({ medicine: allergen._id, name: allergen.name })], diagnoses: ["Check"] }));
    const twice = await Promise.all([sign({ allergyAck: { reason: "Tolerated before" } }), sign({ allergyAck: { reason: "Tolerated before" } })]);
    check("with a reason it is signed, once", twice.every((r) => r.status === 200) && twice[0].data.rxNo === twice[1].data.rxNo, twice.map((r) => `${r.status} ${r.message}`));
    c = await consult();
    check("the reason is stored", c.allergyAck?.reason === "Tolerated before" && c.status === "signed", c.allergyAck);
    const frozen = JSON.stringify([c.complaint, c.items, c.diagnoses, c.version]);
    expect("a signed prescription cannot be edited", await save({ complaint: "Changed" }), 409, /signed/);
    await must("addendum", docB.post(`/consultations/${c._id}/addenda`, { text: "Check addendum" }));
    c = await consult();
    check("an addendum is added and nothing else changes", c.addenda.length === 1 && JSON.stringify([c.complaint, c.items, c.diagnoses, c.version]) === frozen);
    check("signing closes the visit", (await reception.get(`/appointments/${visit._id}`)).data.status === "done");

    // Inpatient orders use the same check.
    const stay = await must("admission", admit(reception, p._id, doctorB._id, beds[2]._id));
    const order = { ...rx({ medicine: allergen._id, name: allergen.name }), times: ["23:59"] };
    expect("an allergy conflict stops an inpatient order", await docB.make(`/admissions/${stay._id}/medication-orders`, order), 422, /allergy warning/);
    expect("a reason lets it through", await docB.make(`/admissions/${stay._id}/medication-orders`, { ...order, allergyAck: { reason: "Needed" } }), 201);

    /* Discharge summary */
    let s = await must("summary", docB.get(`/admissions/${stay._id}/discharge`));
    const path = `/admissions/${stay._id}/discharge`;
    s = await must("summary", docB.patch(path, { version: s.version, items: [rx({ medicine: allergen._id, name: allergen.name })] }));
    expect("a summary needs a diagnosis", await docB.post(`${path}/sign`, { version: s.version }), 400);
    expect("a summary cannot be printed unsigned", await docB.get(`${path}/print`), 409);
    expect("the patient cannot leave without a signed summary", await reception.post(`/admissions/${stay._id}/leave`), 409);
    s = await must("summary", docB.patch(path, { version: s.version, finalDiagnosis: "Check" }));
    expect("an allergy conflict stops the summary", await docB.post(`${path}/sign`, { version: s.version }), 422);
    expect("a nurse cannot sign", await nurse.post(`${path}/sign`, { version: s.version }), 403);
    s = await must("sign", docB.post(`${path}/sign`, { version: s.version, allergyAck: { reason: "Tolerated" } }));
    expect("a signed summary cannot be edited", await docB.patch(path, { version: s.version, finalDiagnosis: "Changed" }), 409, /signed/);
    await must("addendum", docB.post(`${path}/addenda`, { text: "Check addendum" }));
    const after = await must("summary", docB.get(path));
    check("only the addendum is added", after.finalDiagnosis === "Check" && after.addenda.length === 1 && after.version === s.version);
  }

  async function doses() {
    const p = await newPatient(reception);
    await must("visit", walkIn(reception, p._id, doctorA._id));
    await must("allergies", docA.patch(`/patients/${p._id}/allergies`, { allergyStatus: "none_known" }));
    const stay = await must("admission", admit(reception, p._id, doctorA._id, beds[3]._id));
    const now = new Date(Date.now() + 330 * 60_000).toISOString().slice(11, 16);
    const make = (body: object) => docA.make(`/admissions/${stay._id}/medication-orders`, { ...rx(), ...body });
    const order = await must("order", make({ times: [...new Set([now, "23:59"])] }));
    const url = `/medication-orders/${order._id}/doses`;
    const dose = { date: DAY, time: now, status: "given", note: "" };
    expect("a dose not given needs a note", await nurse.post(url, { ...dose, status: "refused" }), 400);
    expect("a time that was not ordered is refused", await nurse.post(url, { ...dose, time: now === "03:33" ? "03:34" : "03:33" }), 400);
    expect("a time in the future is refused", await nurse.post(url, { ...dose, givenAt: new Date(Date.now() + 3_600_000).toISOString() }), 400);
    expect("a time over a day ago is refused", await nurse.post(url, { ...dose, givenAt: new Date(Date.now() - 90_000_000).toISOString() }), 400);
    const both = await Promise.all([nurse, nurse2, nurse, nurse2].map((n) => n.post(url, { ...dose, requestKey: uuid() })));
    same("two nurses at the same moment make one record", both.map((r) => r.status).sort(), [201, 409, 409, 409]);
    check("the others are told who recorded it", both.filter((r) => r.status === 409).every((r) => /already recorded by \S+/.test(r.message)));
    same("one row is stored", await Dose.countDocuments({ order: order._id }), 1);
    const made = both.find((r) => r.status === 201)!.data;
    const [author, other] = both.findIndex((r) => r.status === 201) % 2 ? [nurse2, nurse] : [nurse, nurse2];
    expect("only the author can take a dose back", await other.post(`/doses/${made._id}/void`, { reason: "Wrong" }), 403);
    expect("the author can", await author.post(`/doses/${made._id}/void`, { reason: "Wrong" }), 200);
    expect("the slot is then free again", await nurse.post(url, dose), 201);

    const prn = await must("order", make({ asNeeded: true }));
    const requestKey = uuid();
    const repeats = await Promise.all([1, 2, 3].map(() => nurse.post(`/medication-orders/${prn._id}/doses`, { date: DAY, status: "given", requestKey })));
    check("an as-needed dose sent three times is one record", new Set(repeats.map((r) => r.data?._id)).size === 1 && (await Dose.countDocuments({ order: prn._id })) === 1, repeats.map((r) => r.status));

    const late = await must("order", make({ times: [now] }));
    for (const o of [order, prn, late]) await must("stop", docA.post(`/medication-orders/${o._id}/stop`, { reason: "Check" }));
    expect("a stopped order cannot be stopped again", await docA.post(`/medication-orders/${order._id}/stop`, { reason: "Check" }), 409);
    expect("a stopped order gives no later dose", await nurse.post(url, { ...dose, time: "23:59" }), [400, 409]);
    expect("a stopped as-needed order gives no dose", await nurse.make(`/medication-orders/${prn._id}/doses`, { date: DAY, status: "given" }), 409);
    expect("an earlier slot cannot be given after the stop", await nurse.post(`/medication-orders/${late._id}/doses`, dose), 409, /stopped/);
    expect("but it can be recorded as missed", await nurse.post(`/medication-orders/${late._id}/doses`, { ...dose, status: "missed", note: "Stopped" }), 201);
    const open = (await nurse.get(`/admissions/${stay._id}/bedside`)).data.slots.filter((s: Json) => !s.dose);
    same("no slot of a stopped order stays open", open.length, 0);
  }

  async function labReports() {
    const p = await newPatient(reception);
    await must("visit", walkIn(reception, p._id, doctorA._id));
    const order = await must("order", docA.make("/lab-orders", { patient: p._id, tests: [labTest._id] }));
    const url = `/lab-orders/${order._id}`;
    const results = (alpha: unknown, beta: unknown = "Yes") => [{ test: labTest._id, key: "alpha", value: alpha }, { test: labTest._id, key: "beta", value: beta }];
    expect("results need a sample first", await lab.patch(`${url}/results`, { version: 0, results: results("4") }), 409);
    let o = await must("collect", nurse.post(`${url}/collect`));
    expect("a sample is collected once", await lab.post(`${url}/collect`), 409);
    expect("a word is refused for a number", await lab.patch(`${url}/results`, { version: o.version, results: results("abc") }), 400);
    expect("a choice outside the list is refused", await lab.patch(`${url}/results`, { version: o.version, results: results("4", "Maybe") }), 400);
    expect("results cannot be finished with a gap", await lab.patch(`${url}/results`, { version: o.version, final: true, results: results("4", "") }), 400);
    expect("unfinished results cannot be verified", await pathologist.post(`${url}/verify`, { version: o.version }), 409);
    o = await must("results", lab.patch(`${url}/results`, { version: o.version, final: true, results: results("4") }));
    check("a critical value is flagged", o.hasCritical && o.hasAbnormal && o.tests[0].results[0].flag === "critical_low", o.tests[0].results);
    const told = await Notification.find({ user: docUserA.id, body: `Lab order ${o.orderNo}` }).lean();
    check("the doctor is told at once, as not verified, without the value", told.length === 1 && /Not verified/.test(told[0].title) && !/\b4\b/.test(`${told[0].title}${told[0].body}`.replace(o.orderNo, "")), told);
    expect("an unverified report cannot be printed", await docA.get(`${url}/print`), 409, /not verified/);
    expect("the technician cannot verify", await lab.post(`${url}/verify`, { version: o.version }), 403);
    expect("the doctor cannot verify", await docA.post(`${url}/verify`, { version: o.version }), 403);
    await must("seen", docA.post(`${url}/seen`));
    o = await must("correct", lab.patch(`${url}/results`, { version: o.version, results: results("15") }));
    check("a value corrected after it was seen is unread again", o.seenAt === null && !o.hasCritical && o.tests[0].results[0].flag === "normal", o.seenAt);
    const verified = await Promise.all([1, 2].map(() => pathologist.post(`${url}/verify`, { version: o.version })));
    same("a report is verified once", verified.map((r) => r.status).sort(), [200, 409]);
    o = verified.find((r) => r.status === 200)!.data;
    expect("a verified report cannot be overwritten", await lab.patch(`${url}/results`, { version: o.version, results: results("16") }), 409, /Revise/);
    expect("a verified report prints", await docA.get(`${url}/print`), 200);
    await must("seen", docA.post(`${url}/seen`));
    expect("a revision needs a reason", await pathologist.post(`${url}/revise`, { version: o.version, results: results("31") }), 400);
    o = await must("revise", pathologist.post(`${url}/revise`, { version: o.version, results: results("31"), reason: "Wrong entry" }));
    const stored = await LabOrder.findById(order._id).lean();
    const old = (stored?.revisions[0]?.before as Json)?.tests[0].results[0].value;
    check("the old value is kept, the new one is flagged and unread", old === "15" && o.tests[0].results[0].flag === "critical_high" && o.seenAt === null && o.revisions.length === 1, { old });
    for (const [value, flag] of [["5", "critical_low"], ["5.1", "low"], ["10", "normal"], ["20", "normal"], ["20.1", "high"], ["30", "critical_high"], ["Not done", null]] as const) {
      o = await must("revise", pathologist.post(`${url}/revise`, { version: o.version, results: results(value), reason: "Check" }));
      same(`${value} is flagged ${flag}`, o.tests[0].results[0].flag, flag);
    }
    const second = await must("order", docA.make("/lab-orders", { patient: p._id, tests: [labTest._id] }));
    await must("cancel", docA.post(`/lab-orders/${second._id}/cancel`, { reason: "Check" }));
    same("a cancelled order leaves no open charge", await Charge.countDocuments({ labOrder: second._id, status: "open" }), 0);
    const free = await must("free test", owner.post("/lab-tests", { name: `Check free ${RUN}`, code: `FR${RUN}`, pricePaise: 0, parameters: [{ name: "A", kind: "number", ranges: [] }] }));
    same("a test without a price has nothing to pay", (await must("order", docA.make("/lab-orders", { patient: p._id, tests: [free._id] }))).paid, true);
    expect("a cancelled order takes no sample", await lab.post(`/lab-orders/${second._id}/collect`), 409);
  }

  /* ---------- 3. Queue and beds ---------- */

  async function queue() {
    const doctor = await must("doctor", owner.post("/doctors", doctorBody("Dr. Check Queue")));
    const people: Json[] = await Promise.all(Array.from({ length: 8 }, () => newPatient(reception)));
    const visits = await Promise.all(people.map((p) => walkIn(reception, p._id, doctor._id)));
    same("eight tokens at once are 1 to 8", visits.map((v) => v.data?.tokenNo).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
    const board = async () => (await must("queue", reception.get(`/queue?doctor=${doctor._id}`))).doctors[0];
    const waiting = (await board()).waiting;
    check("the queue is in order of arrival", waiting.every((v: Json, i: number) => !i || v.arrivedAt >= waiting[i - 1].arrivedAt) && waiting.length === 8);

    const p = await newPatient(reception);
    const twice = await Promise.all([1, 2].map(() => walkIn(reception, p._id, doctor._id)));
    same("one patient cannot hold two tokens", twice.map((r) => r.status).sort(), [201, 409]);
    const p2 = await newPatient(reception);
    const requestKey = uuid();
    const copies = await Promise.all([1, 2, 3].map(() => walkIn(reception, p2._id, doctor._id, { requestKey })));
    check("one form sent three times gives one token", copies.every((r) => r.status < 300) && new Set(copies.map((r) => r.data._id)).size === 1, copies.map((r) => `${r.status} ${r.message}`));
    same("and one fee", await Charge.countDocuments({ appointment: copies.find((r) => r.data)?.data._id }), 1);

    await must("priority", reception.patch(`/appointments/${visits[7].data._id}`, { priority: "emergency" }));
    same("an emergency moves to the front", (await board()).waiting[0]._id, visits[7].data._id);
    const calls = await Promise.all([1, 2, 3].map(() => reception.post(`/queue/${doctor._id}/next`)));
    same("three calls at once bring in one patient", calls.map((r) => r.status).sort(), [200, 409, 409]);
    same("it is the emergency", calls.find((r) => r.status === 200)!.data._id, visits[7].data._id);
    const first = (await board()).waiting[0];
    expect("a second patient waits for the first", await reception.post(`/appointments/${first._id}/move`, { move: "call" }), 409, /Finish or hold/);
    expect("hold", await reception.post(`/appointments/${visits[7].data._id}/move`, { move: "hold" }), 200);
    expect("a wrong move is refused", await reception.post(`/appointments/${visits[7].data._id}/move`, { move: "skip" }), 409);
    expect("a cancel needs a reason", await reception.post(`/appointments/${first._id}/move`, { move: "cancel" }), 400);
    expect("cancel", await reception.post(`/appointments/${first._id}/move`, { move: "cancel", reason: "Check" }), 200);
    same("cancelling removes the open fee", await Charge.countDocuments({ appointment: first._id, status: "open" }), 0);

    const date = addDays(DAY, 1);
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => newPatient(reception)));
    const booked = await Promise.all([a, b].map((x) => reception.make("/appointments", { patient: x._id, doctor: doctor._id, date, slot: "10:00" })));
    same("one slot goes to one patient", booked.map((r) => r.status).sort(), [201, 409]);
    const other = await must("booking", reception.make("/appointments", { patient: c._id, doctor: doctor._id, date, slot: "10:10" }));
    expect("a visit cannot move to a taken slot", await reception.patch(`/appointments/${other._id}`, { slot: "10:00" }), 409, /just taken/);
    same("the old slot stays", (await reception.get(`/appointments/${other._id}`)).data.slot, "10:10");
    expect("no booking on an earlier day", await reception.make("/appointments", { patient: c._id, doctor: doctor._id, date: addDays(DAY, -1), slot: "10:00" }), 400);
    expect("no booking after 60 days", await reception.make("/appointments", { patient: c._id, doctor: doctor._id, date: addDays(DAY, 61), slot: "10:00" }), 400);
    expect("no booking between slots", await reception.make("/appointments", { patient: c._id, doctor: doctor._id, date, slot: "10:05" }), 400);
    expect("no check-in before the day", await reception.post(`/appointments/${other._id}/move`, { move: "check_in" }), 409);
    await must("leave", call(owner.token, "PUT", `/doctors/${doctor._id}/leaves`, { leaves: [{ date: addDays(DAY, 2) }] }));
    expect("no booking on leave", await reception.make("/appointments", { patient: c._id, doctor: doctor._id, date: addDays(DAY, 2), slot: "10:00" }), 409, /leave/);

    // A patient registered by a double click.
    const form = { requestKey: uuid(), name: uniqueName(), sex: "female", ageYears: 30, phone: String(++phones) };
    const same2 = await Promise.all([1, 2, 3].map(() => reception.post("/patients", form)));
    check("one registration sent three times is one patient", same2.every((r) => r.status < 300) && new Set(same2.map((r) => r.data._id)).size === 1, same2.map((r) => `${r.status} ${r.message}`));
    expect("a likely duplicate is stopped", await reception.make("/patients", { ...form, requestKey: uuid() }), 409, /similar patient/);
  }

  async function bedMoves() {
    const [a, b, c, d]: Json[] = await Promise.all([1, 2, 3, 4].map(() => newPatient(reception)));
    const race = await Promise.all([a, b].map((p) => admit(reception, p._id, doctorA._id, beds[4]._id)));
    same("two admissions into one bed give one", race.map((r) => r.status).sort(), [201, 409]);
    const stay = race.find((r) => r.status === 201)!.data;
    same("the bed holds that admission", String((await Bed.findById(beds[4]._id).lean())?.admission), stay._id);
    const two = await Promise.all([5, 6].map((n) => admit(reception, c._id, doctorA._id, beds[n]._id)));
    same("one patient cannot be in two beds", two.map((r) => r.status).sort(), [201, 409]);
    same("the bed that was not used is free again", (await Bed.find({ _id: { $in: [beds[5]._id, beds[6]._id] } }).lean()).map((x) => x.status).sort(), ["free", "occupied"]);
    const requestKey = uuid();
    const copies = await Promise.all([1, 2, 3].map(() => admit(reception, d._id, doctorA._id, beds[7]._id, { requestKey })));
    check("one admission form sent three times is one stay", copies.every((r) => r.status < 300) && new Set(copies.map((r) => r.data._id)).size === 1, copies.map((r) => `${r.status} ${r.message}`));
    const third = copies.find((r) => r.data)!.data;

    expect("a transfer to a taken bed is refused", await reception.post(`/admissions/${stay._id}/transfer`, { bed: beds[7]._id, reason: "Check" }), 409);
    const both = await Promise.all([stay, third].map((s) => reception.post(`/admissions/${s._id}/transfer`, { bed: beds[8]._id, reason: "Check" })));
    same("two transfers into one bed give one", both.map((r) => r.status).sort(), [200, 409]);
    const moved = both.find((r) => r.status === 200)!.data;
    check("the stay is closed and a new one opened", moved.stays.length === 2 && moved.stays[0].to && !moved.stays[1].to && moved.bed._id === beds[8]._id);
    same("the old bed goes to cleaning", (await Bed.findById(moved.stays[0].bed).lean())?.status, "cleaning");
    const split = await Promise.all([9, 10].map((n) => reception.post(`/admissions/${moved._id}/transfer`, { bed: beds[n]._id, reason: "Check" })));
    const stays = (await Admission.findById(moved._id).lean())!;
    const held = await Bed.find({ admission: moved._id, status: "occupied" }).lean();
    check("two transfers of one patient leave one bed held", held.length === 1 && held[0]._id.equals(stays.bed) && split.some((r) => r.status === 200), held.length);
    expect("an occupied bed cannot be freed by hand", await nurse.patch(`/beds/${held[0]._id}`, { status: "free" }), 409);
    expect("a cleaned bed can", await nurse.patch(`/beds/${moved.stays[0].bed}`, { status: "free" }), 200);
    expect("a used bed cannot be removed", await as.admin.get("/beds/board").then(() => call(as.admin.token, "DELETE", `/beds/${moved.stays[0].bed}`)), 409);

    // Discharge
    let s = await must("summary", docA.get(`/admissions/${moved._id}/discharge`));
    s = await must("summary", docA.patch(`/admissions/${moved._id}/discharge`, { version: s.version, finalDiagnosis: "Check" }));
    await must("sign", docA.post(`/admissions/${moved._id}/discharge/sign`, { version: s.version }));
    expect("nobody leaves before the final bill", await reception.post(`/admissions/${moved._id}/leave`), 409, /final bill/);
    expect("reception cannot make the final bill", await reception.make(`/admissions/${moved._id}/final-bill`), 403);
    const bill = await must("final bill", as.billing.make(`/admissions/${moved._id}/final-bill`));
    expect("an unpaid bill needs a reason", await reception.post(`/admissions/${moved._id}/leave`), 422);
    expect("then the patient may leave", await reception.post(`/admissions/${moved._id}/leave`, { dueReason: "Pays tomorrow" }), 200);
    expect("a repeated leave changes nothing", await reception.post(`/admissions/${moved._id}/leave`, { dueReason: "Pays tomorrow" }), 200);
    const bed = await Bed.findById(held[0]._id).lean();
    check("leaving frees the bed for cleaning", bed?.status === "cleaning" && !bed.admission);
    check("the patient can be admitted again", !(await Admission.exists({ patient: moved.patient._id, activeKey: { $exists: true } })));
    expect("the final bill can no longer be cancelled", await as.billing.post(`/bills/${bill._id}/cancel`, { reason: "Check" }), 409);
    expect("no dose or note after leaving", await nurse.make(`/admissions/${moved._id}/notes`, { text: "Late" }), 409);
  }

  /* ---------- 4. Money and stock, in the hospital with a GSTIN ---------- */

  async function money() {
    const me = ownerB;
    const [s1, s2]: Json[] = await Promise.all([me.post("/services", { name: "Check one", code: `ONE${RUN}`, group: "procedure", pricePaise: 33_333, taxRate: 18 }), me.post("/services", { name: "Check two", code: `TWO${RUN}`, group: "nursing", pricePaise: 10_001, taxRate: 5 })].map((r) => must("service", r)));
    const p = await newPatient(me);
    const services = [{ service: s1._id, qty: 3 }, { service: s2._id, qty: 2 }];
    // 3 x 333.33 = 999.99 and 2 x 100.01 = 200.02, less 100.00 shared 83.33 and 16.67, tax 18% on 916.66 and 5% on 183.35.
    const requestKey = uuid();
    const copies = await Promise.all([1, 2, 3].map(() => me.post("/bills", { requestKey, patient: p._id, charges: [], services, discountPaise: 10_000, discountReason: "Check", payment: { mode: "upi", amountPaise: 50_000 } })));
    check("one bill sent three times is one bill", copies.every((r) => r.status < 300) && new Set(copies.map((r) => r.data._id)).size === 1, copies.map((r) => `${r.status} ${r.message}`));
    let bill = (await me.get(`/bills/${copies[0].data._id}`)).data;
    same("discount, tax and rounding match the sum done by hand", [bill.subtotalPaise, bill.discountPaise, bill.taxablePaise, bill.cgstPaise, bill.sgstPaise, bill.roundOffPaise, bill.totalPaise], [120_001, 10_000, 110_001, 8_709, 8_708, -18, 127_400]);
    same("lines match the sum done by hand", bill.lines.map((l: Json) => [l.discountPaise, l.taxablePaise, l.taxPaise]), [[8_333, 91_666, 16_500], [1_667, 18_335, 917]]);
    same("the payment is taken once", [bill.payments.length, bill.paidPaise, bill.balancePaise], [1, 50_000, 77_400]);
    expect("the same key later returns the same bill", await me.post("/bills", { requestKey, patient: p._id, charges: [], services }), 200);
    expect("a discount needs a reason", await me.make("/bills", { patient: p._id, services, discountPaise: 100 }), 400);
    expect("a discount above the bill is refused", await me.make("/bills", { patient: p._id, services, discountPaise: 120_002, discountReason: "x" }), 400);

    const pay = (body: object) => me.make("/payments", { bill: bill._id, mode: "cash", ...body });
    expect("a payment above the balance is refused", await pay({ amountPaise: 77_401 }), 409, /more than the balance/);
    const key = uuid();
    const paid = await Promise.all([1, 2, 3].map(() => pay({ amountPaise: 30_000, requestKey: key })));
    check("one payment sent three times counts once", new Set(paid.map((r) => r.data?._id)).size === 1 && (await me.get(`/bills/${bill._id}`)).data.balancePaise === 47_400, paid.map((r) => r.status));
    const race = await Promise.all([1, 2, 3].map(() => pay({ amountPaise: 47_400 })));
    same("three payments of the whole balance give one", race.map((r) => r.status).sort(), [201, 409, 409]);
    const refund = (body: object) => me.make("/refunds", { bill: bill._id, mode: "cash", reason: "Check", ...body });
    expect("nothing can be refunded from a settled bill", await refund({ amountPaise: 1 }), 409, /Only ₹0.00/);
    const line = bill.lines[1]._id;
    const credits = await Promise.all([1, 2, 3].map(() => me.make(`/bills/${bill._id}/credit`, { lines: [{ line, qty: 1 }], reason: "Check" })));
    same("credits at once never pass the quantity", credits.map((r) => r.status).sort(), [200, 200, 409]);
    bill = (await me.get(`/bills/${bill._id}`)).data;
    same("the credit is the line with its tax", [bill.creditedPaise, bill.balancePaise, bill.payState], [19_252, -19_252, "refund_due"]);
    expect("a refund above the credit is refused", await refund({ amountPaise: 19_253 }), 409, /Only ₹192.52/);
    const back = await Promise.all([1, 2, 3].map(() => refund({ amountPaise: 19_252 })));
    same("three refunds at once give one", back.map((r) => r.status).sort(), [201, 409, 409]);
    expect("a bill can be cancelled", await me.post(`/bills/${bill._id}/cancel`, { reason: "Check" }), 200);
    await me.post(`/bills/${bill._id}/cancel`, { reason: "Again" });
    bill = (await me.get(`/bills/${bill._id}`)).data;
    same("a cancelled bill is credited in full, once", [bill.status, bill.creditedPaise, bill.balancePaise], ["cancelled", 127_400, -(127_400 - 19_252)]);
    expect("a cancelled bill takes no payment", await pay({ amountPaise: 100 }), 409);
    expect("what was paid can be given back", await refund({ amountPaise: 108_148 }), 201);
    same("and the balance is zero", (await me.get(`/bills/${bill._id}`)).data.balancePaise, 0);

    // Charges and two bills at once
    const visit = await must("visit", walkIn(me, p._id, doctorOfB._id));
    const charge = (await must("charges", me.get(`/charges?patient=${p._id}&status=open`)))[0];
    same("the visit fee is a charge", [charge.totalPaise, visit.feePaise], [50_000, 50_000]);
    const double = await Promise.all([1, 2, 3].map(() => me.make("/bills", { patient: p._id, charges: [charge._id], services: [] })));
    same("one charge goes on one bill", double.map((r) => r.status).sort(), [201, 409, 409]);
    const [chargeKey, chargeForm] = [uuid(), { patient: p._id, service: s1._id, qty: 2 }];
    const added = await Promise.all([1, 2, 3].map(() => me.post("/charges", { requestKey: chargeKey, ...chargeForm })));
    check("one charge sent three times is one charge, with tax", new Set(added.map((r) => r.data?._id)).size === 1 && added[0].data.totalPaise === 66_666 + 12_000, added.map((r) => r.data?.totalPaise));
    // At reception, 10% is the limit.
    const demoPatient = await newPatient(reception);
    const demoService = (await must("services", owner.get("/services"))).items.find((s: Json) => s.pricePaise >= 10_000);
    const cut = (pct: number) => reception.make("/bills", { patient: demoPatient._id, charges: [], services: [{ service: demoService._id, qty: 1 }], discountPaise: (demoService.pricePaise * pct) / 100, discountReason: "Check" });
    expect("reception may give the hospital's limit", await cut(10), 201);
    expect("but not more", await cut(11), 403, /approval/);

    /* Final bill: 2 days in a 6,500 room with 5% tax, 1 in ICU without, today free. One service, 5,000 deposit. */
    const [room, icu]: Json[] = await Promise.all([me.post("/wards", { name: "Rooms", type: "private", ratePaise: 650_000 }), me.post("/wards", { name: "ICU", type: "icu", ratePaise: 900_000 })].map((r) => must("ward", r)));
    const [r1, r2] = await must("beds", me.post(`/wards/${room._id}/beds`, { labels: ["R1", "R2"] }));
    const [i1] = await must("beds", me.post(`/wards/${icu._id}/beds`, { labels: ["I1"] }));
    const q = await newPatient(me);
    const stay = await must("admission", admit(me, q._id, doctorOfB._id, r1._id));
    await must("transfer", me.post(`/admissions/${stay._id}/transfer`, { bed: i1._id, reason: "Check" }));
    const row = (await Admission.findById(stay._id).lean())!;
    const [came, went] = [momentOf(addDays(DAY, -3), "10:00"), momentOf(addDays(DAY, -1), "09:00")];
    await Admission.updateOne({ _id: stay._id }, { admittedAt: came, stays: [{ ...row.stays[0], from: came, to: went }, { ...row.stays[1], from: went }] });
    const depositKey = uuid();
    const deposits = await Promise.all([1, 2].map(() => me.post("/payments", { requestKey: depositKey, admission: stay._id, mode: "cash", amountPaise: 500_000 })));
    check("one deposit sent twice counts once", (await me.get(`/admissions/${stay._id}`)).data.depositPaise === 500_000, deposits.map((r) => r.status));
    expect("more than the deposit cannot be refunded", await me.make("/refunds", { admission: stay._id, mode: "cash", amountPaise: 500_001, reason: "x" }), 409);
    await must("charge", me.make("/charges", { patient: q._id, admission: stay._id, service: s1._id, qty: 1 }));
    same("the running bill counts today while the patient is in", (await me.get(`/admissions/${stay._id}/running-bill`)).data.totalPaise, 1_365_000 + 1_800_000 + 39_333);
    const s = await must("summary", me.get(`/admissions/${stay._id}/discharge`));
    const w = await must("summary", me.patch(`/admissions/${stay._id}/discharge`, { version: s.version, finalDiagnosis: "Check" }));
    expect("no final bill before the summary", await me.make(`/admissions/${stay._id}/final-bill`), 409);
    await must("sign", me.post(`/admissions/${stay._id}/discharge/sign`, { version: w.version }));
    const finals = await Promise.all([1, 2, 3].map(() => me.make(`/admissions/${stay._id}/final-bill`)));
    same("final bills at once make one", [await Bill.countDocuments({ admission: stay._id }), finals.every((r) => r.status === 201 || r.status === 409)], [1, true]);
    let last = (await me.get(`/bills/${finals.find((r) => r.data)!.data._id}`)).data;
    same("bed days, room tax, service and rounding match the sum done by hand", [last.taxablePaise, last.cgstPaise + last.sgstPaise, last.roundOffPaise, last.totalPaise], [2_233_333, 71_000, -33, 2_304_300]);
    same("the deposit is moved once", [last.depositAppliedPaise, last.paidPaise, last.balancePaise], [500_000, 500_000, 1_804_300]);
    expect("no charge after the final bill", await me.make("/charges", { patient: q._id, admission: stay._id, service: s1._id, qty: 1 }), 409, /final bill/);
    expect("no deposit after the final bill", await me.make("/payments", { admission: stay._id, mode: "cash", amountPaise: 100 }), 409);
    await must("cancel", me.post(`/bills/${last._id}/cancel`, { reason: "Check" }));
    same("cancelling hands the deposit back and opens the charges", [(await me.get(`/admissions/${stay._id}`)).data.depositPaise, await Charge.countDocuments({ admission: stay._id, status: "open" })], [500_000, 1]);
    last = await must("final bill", me.make(`/admissions/${stay._id}/final-bill`, { discountPaise: 100_000, discountReason: "Check" }));
    // 1,000.00 shared over the lines by value; tax falls with it.
    const taxable = [650_000, 650_000, 900_000, 33_333];
    const off = taxable.map((t) => (t * 100_000) / 2_233_333);
    const tax = (t: number, o: number, rate: number) => ((t - o) * rate) / 100;
    const byHand = 2_133_333 + tax(taxable[0], off[0], 5) * 2 + tax(taxable[3], off[3], 18);
    check("it can be made again, with a discount", Math.abs(last.totalPaise - byHand) <= 52 && last.totalPaise % 100 === 0 && last.discountPaise === 100_000, [last.totalPaise, byHand]);
    same("a stay that began today is one bed day", (await must("bill", (async () => {
      const x = await newPatient(me);
      const st = await must("admission", admit(me, x._id, doctorOfB._id, r2._id));
      const a = await must("summary", me.get(`/admissions/${st._id}/discharge`));
      const c = await must("summary", me.patch(`/admissions/${st._id}/discharge`, { version: a.version, finalDiagnosis: "Check" }));
      await must("sign", me.post(`/admissions/${st._id}/discharge/sign`, { version: c.version }));
      return me.make(`/admissions/${st._id}/final-bill`);
    })())).totalPaise, 682_500);
  }

  async function stock() {
    const me = ownerB;
    const supplier = await must("supplier", me.post("/suppliers", { name: `Check supplier ${RUN}` }));
    const medicine = await must("medicine", me.post("/medicines", { name: "Check sale", form: "tablet", unitsPerPack: 10, taxRate: 5 }));
    const line = (batchNo: string, expiry: string, packs: number) => ({ medicine: medicine._id, batchNo, expiry, packs, packCostPaise: 5_000, packMrpPaise: 10_500 });
    const [soon, later] = [addDays(DAY, 100).slice(0, 7), addDays(DAY, 400).slice(0, 7)];
    const invoice = { requestKey: uuid(), supplier: supplier._id, invoiceNo: "CHECK-1", invoiceOn: DAY, lines: [line("LATE", later, 2), line("SOON", soon, 1)] };
    const bought = await Promise.all([1, 2, 3].map(() => me.post("/purchases", invoice)));
    check("one invoice sent three times is one purchase", new Set(bought.map((r) => r.data?._id)).size === 1, bought.map((r) => r.status));
    const units = async () => (await Batch.find({ medicine: medicine._id, batchNo: { $ne: "OLD" } }).sort({ expiry: 1 }).lean()).map((b) => b.qtyUnits);
    same("and its stock is added once", await units(), [10, 20]);
    expect("the same invoice number is refused", await me.post("/purchases", { ...invoice, requestKey: uuid() }), 409, /already entered/);
    expect("expired stock cannot be received", await me.make("/purchases", { ...invoice, requestKey: uuid(), invoiceNo: "CHECK-2", lines: [line("X", addDays(DAY, -60).slice(0, 7), 1)] }), 400);

    const sell = (n: number, extra: object = {}, more: object = {}) => me.make("/sales", { customerName: "Check", lines: [{ medicine: medicine._id, units: n, ...extra }], ...more });
    const first = await must("sale", sell(15));
    same("the earliest expiry is sold first", first.lines.map((l: Json) => [l.batchNo, l.units]), [["SOON", 10], ["LATE", 5]]);
    const bill = (await me.get(`/bills/${first.bill}`)).data;
    // MRP 105.00 a strip with 5% inside: 105.00 is 100.00 + 5.00, half a strip 52.50 is 50.00 + 2.50.
    same("tax is taken out of the MRP", [bill.taxablePaise, bill.cgstPaise, bill.sgstPaise, bill.roundOffPaise, bill.totalPaise], [15_000, 375, 375, 50, 15_800]);

    const expired = await Batch.create({ org: orgB._id, medicine: medicine._id, batchNo: "OLD", expiry: addDays(DAY, -1), qtyUnits: 100, packMrpPaise: 10_500, packCostPaise: 1, unitsPerPack: 10, receivedAt: new Date() });
    expect("an expired batch is refused", await sell(1, { batch: expired._id }), 409);
    expect("expired units are not counted as stock", await sell(16), 409, /Only 15 units/);
    const race = await Promise.all([10, 10, 10].map((n) => sell(n)));
    same("sales at once for the last units give one", race.map((r) => r.status).sort(), [201, 409, 409]);
    same("stock is not negative", await units(), [0, 5]);
    const requestKey = uuid();
    const copies = await Promise.all([1, 2, 3].map(() => sell(5, {}, { requestKey, payment: { mode: "cash", amountPaise: 5_250 } })));
    check("one sale of the last units sent three times is one sale", copies.every((r) => r.status < 300) && new Set(copies.map((r) => r.data._id)).size === 1, copies.map((r) => `${r.status} ${r.message}`));
    same("nothing is left", await units(), [0, 0]);
    same("the sale is paid once", (await me.get(`/bills/${copies.find((r) => r.data)!.data.bill}`)).data.payments.length, 1);

    const back = (n: number, extra: object = {}) => me.make(`/sales/${first._id}/return`, { lines: [{ line: first.lines[0]._id, units: n, restock: true }], reason: "Check", ...extra });
    expect("more than was sold cannot come back", await back(11), 409, /Only 10 units/);
    const returnKey = uuid();
    const returned = await Promise.all([1, 2, 3].map(() => back(4, { requestKey: returnKey })));
    check("one return sent three times counts once", returned.every((r) => r.status === 200) && (await units())[0] === 4, returned.map((r) => `${r.status} ${r.message}`));
    const rest = await Promise.all([back(4), back(4)]);
    same("returns at once never pass what was sold", rest.map((r) => r.status).sort(), [200, 409]);
    same("units are back in the same batch", await units(), [8, 0]);
    same("the bill is credited for 8 of 10", (await me.get(`/bills/${first.bill}`)).data.creditedPaise, 8_400);

    const [batch] = await Batch.find({ medicine: medicine._id, batchNo: "SOON" }).lean();
    expect("stock cannot be adjusted below zero", await me.make(`/batches/${batch._id}/adjust`, { units: -9, kind: "adjust", reason: "Check" }), 409);
    const adjustKey = uuid();
    await Promise.all([1, 2].map(() => me.post(`/batches/${batch._id}/adjust`, { requestKey: adjustKey, units: -3, kind: "adjust", reason: "Check" })));
    same("one adjustment sent twice counts once", await units(), [5, 0]);
    const moves = await StockMove.aggregate<{ _id: Types.ObjectId; units: number }>([{ $match: { medicine: new Types.ObjectId(medicine._id) } }, { $group: { _id: "$batch", units: { $sum: "$units" } } }]);
    const batches = await Batch.find({ medicine: medicine._id, batchNo: { $ne: "OLD" } }).lean();
    check("stock history adds up to the stock", batches.every((b) => (moves.find((m) => m._id.equals(b._id))?.units ?? 0) === b.qtyUnits));

    const controlled = await must("medicine", me.post("/medicines", { name: "Check H1", form: "tablet", unitsPerPack: 1, schedule: "H1" }));
    expect("a Schedule H1 medicine needs a prescriber", await me.make("/sales", { customerName: "x", lines: [{ medicine: controlled._id, units: 1 }] }), 400, /prescription/);
    const x = await must("medicine", me.post("/medicines", { name: "Check X", form: "tablet", unitsPerPack: 1, schedule: "X" }));
    expect("Schedule X is refused", await me.make("/sales", { customerName: "x", prescriberName: "x", prescriberAddress: "x", lines: [{ medicine: x._id, units: 1 }] }), 400, /Schedule X/);
  }

  /* ---------- 5. Bad input ---------- */

  async function badInput() {
    const me = ownerB;
    const p = await newPatient(me);
    const id = p._id;
    const seen: string[] = [];
    const note = (label: string, r: Reply, want4xx = true) => { if (r.status >= 500 || (want4xx && (r.status < 400 || !r.message)) || /Mongo|BSON|Cast|undefined|\$/.test(r.message)) seen.push(`${label}: ${r.status} ${r.message}`); };

    const gets = ["/doctors", "/services", "/patients", "/appointments", "/admissions", "/lab-tests", "/lab-orders", "/medicines", "/suppliers", "/purchases", "/sales", "/bills", "/payments", "/reports/h1", "/access-log", "/users", "/activity", "/login-history", "/messages", "/notifications"];
    const queries = ["page=99999999999999999999", "page=1e300&limit=100", "page=-5&limit=-5", "page=abc&limit=abc", "limit=100000000", "page=1.5&limit=2.5", "page=Infinity", "q=%00", "q=(((&search=[[[", "q=%5C&search=%5C", "q[$ne]=1&status[$ne]=1", "q=a&q=b", `q=${"x".repeat(3000)}`, "search=%00"];
    await pool(gets.flatMap((path) => queries.map((query) => `${path}?${query}`)), async (path) => {
      const r = await me.get(path);
      note(path.slice(0, 60), r, false);
      if (r.data?.limit > 100 || r.data?.items?.length > 100) seen.push(`${path}: more than 100 rows`);
    });
    same(`${gets.length} lists take ${queries.length} odd queries`, seen.splice(0), []);

    const strict = ["/appointments?from=2026-02-30", "/appointments?from=abc", `/appointments?from=${DAY}&to=2020-01-01`, "/appointments?from=2020-01-01", "/appointments?status=x", "/appointments?doctor=x", "/patients/x", "/patients/duplicates?dob=2026-13-01", "/queue?date=2026-00-10", `/patients/${id}/chart?before=x`, "/admissions/x/bedside", "/bills/x", "/bills?kind=x", "/payments?mode=x", "/reports/revenue?from=1-1-1", "/medicines?filter=x", "/charges", "/charges?patient=x", "/lab-orders?admission=x", "/home/nurse?ward=x", "/beds/board?ward=x", "/access-log?user=x", `/doctors/${doctorOfB._id}/slots?date=x`, "/prescriptions/to-dispense?date=x"];
    await pool(strict, async (path) => note(path, await me.get(path)));
    same(`${strict.length} malformed ids and dates are refused`, seen.splice(0), []);

    const evil: unknown[] = [{ $ne: null }, { $gt: "" }, ["x"], [], null, true, -1, 0, 1.5, 1e30, "", "x", "\u0000", "2026-02-30"];
    const service = await must("service", me.post("/services", { name: "Bad", code: `BAD${RUN}`, group: "other", pricePaise: 100 }));
    const medicine = await must("medicine", me.post("/medicines", { name: "Bad", form: "tablet", unitsPerPack: 10 }));
    const supplier = await must("supplier", me.post("/suppliers", { name: `Bad ${RUN}` }));
    const wardB = await must("ward", me.post("/wards", { name: "Bad", type: "general", ratePaise: 100 }));
    const [bed] = await must("bed", me.post(`/wards/${wardB._id}/beds`, { labels: ["B"] }));
    const test = await must("test", me.post("/lab-tests", { name: "Bad", code: `BT${RUN}`, pricePaise: 100, parameters: [{ name: "A", kind: "number", ranges: [] }] }));
    const doctor = doctorOfB._id;
    const range = { sex: "any", ageFromDays: 0, ageToDays: 1 };
    /** A good body, and the fields that every bad value must be refused for. */
    const forms: [string, Json, string[]][] = [
      ["/patients", { name: "Bad person", sex: "male", ageYears: 5, phone: "9000000000", confirmDuplicate: true }, ["requestKey", "sex", "phone"]],
      ["/appointments", { patient: id, doctor, date: addDays(DAY, 1), slot: "10:00" }, ["requestKey", "patient", "doctor", "slot"]],
      ["/admissions", { patient: id, doctor, bed: bed._id, reason: "x" }, ["requestKey", "patient", "doctor", "bed"]],
      ["/vitals", { patient: id, pulse: 80 }, ["requestKey", "patient"]],
      ["/lab-orders", { patient: id, tests: [test._id] }, ["requestKey", "patient", "tests"]],
      ["/charges", { patient: id, service: service._id, qty: 1 }, ["requestKey", "patient", "service", "qty"]],
      ["/bills", { patient: id, services: [{ service: service._id, qty: 1 }] }, ["requestKey", "patient"]],
      ["/payments", { admission: newId(), mode: "cash", amountPaise: 100 }, ["requestKey", "admission", "mode", "amountPaise"]],
      ["/refunds", { bill: newId(), mode: "cash", amountPaise: 100, reason: "x" }, ["requestKey", "bill", "mode", "amountPaise"]],
      ["/sales", { customerName: "x", lines: [{ medicine: medicine._id, units: 1 }] }, ["requestKey", "lines"]],
      ["/purchases", { supplier: supplier._id, invoiceNo: "B", invoiceOn: DAY, lines: [{ medicine: medicine._id, batchNo: "1", expiry: addDays(DAY, 400), packs: 1, packCostPaise: 1, packMrpPaise: 1 }] }, ["requestKey", "supplier", "invoiceOn", "lines"]],
      ["/services", { name: "x", code: "x", group: "other", pricePaise: 1 }, ["group"]],
      ["/doctors", doctorBody("x"), ["tokenCode"]],
      ["/wards", { name: "x", type: "general", ratePaise: 1 }, ["type"]],
      ["/lab-tests", { name: "x", code: "x", pricePaise: 1, parameters: [{ name: "A", kind: "number", ranges: [range] }] }, ["parameters"]],
      ["/medicines", { name: "x", form: "tablet", unitsPerPack: 1 }, ["form"]],
    ];
    await pool(forms.flatMap(([path, good, fields]) => fields.flatMap((field) => evil.map((value) => ({ path, good, field, value })))), async ({ path, good, field, value }) => {
      note(`${path} ${field}=${JSON.stringify(value)}`, await call(me.token, "POST", path, { requestKey: uuid(), ...good, [field]: value }));
    });
    same("bad values in the main fields of every form are refused", seen.splice(0), []);

    // Any field may hold anything: refused or cleaned, never a server error.
    await pool(forms.flatMap(([path, good]) => Object.keys(good).flatMap((field) => [{ $ne: null }, null, [null], [[]], -1, 1e308, "\u0000"].map((value) => ({ path, good, field, value })))), async ({ path, good, field, value }) => {
      note(`${path} ${field}=${JSON.stringify(value)}`, await call(me.token, "POST", path, { requestKey: uuid(), ...good, [field]: value }), false);
    });
    same("no field of any form causes a server error", seen.splice(0), []);

    const amounts = [-100, 0, 0.5, 100.5, 1e15, Number.MAX_SAFE_INTEGER, "abc", { $gt: 0 }, null];
    const one = (await must("bill", me.make("/bills", { patient: id, services: [{ service: service._id, qty: 1 }] })))._id;
    await pool(amounts, async (amountPaise) => {
      note(`payment ${JSON.stringify(amountPaise)}`, await me.make("/payments", { bill: one, mode: "cash", amountPaise }));
      note(`refund ${JSON.stringify(amountPaise)}`, await me.make("/refunds", { bill: one, mode: "cash", amountPaise, reason: "x" }));
      if (amountPaise !== 0 && amountPaise !== null) note(`discount ${JSON.stringify(amountPaise)}`, await me.make("/bills", { patient: id, services: [{ service: service._id, qty: 1 }], discountPaise: amountPaise, discountReason: "x" }));
      note(`qty ${JSON.stringify(amountPaise)}`, await me.make("/bills", { patient: id, services: [{ service: service._id, qty: amountPaise }] }));
      note(`units ${JSON.stringify(amountPaise)}`, await me.make("/sales", { customerName: "x", lines: [{ medicine: medicine._id, units: amountPaise }] }));
      if (amountPaise !== 0) note(`price ${JSON.stringify(amountPaise)}`, await me.post("/services", { name: "x", code: uuid().slice(0, 8), group: "other", pricePaise: amountPaise }));
    });
    same("negative, zero, fractional and huge amounts are refused", seen.splice(0), []);
    const big = await me.make("/purchases", { supplier: supplier._id, invoiceNo: "BIG", invoiceOn: DAY, lines: [{ medicine: medicine._id, batchNo: "BIG", expiry: addDays(DAY, 400), packs: 100_000, packCostPaise: 1e10, packMrpPaise: 1e10, taxRate: 40 }] });
    note("the largest purchase", big, false);

    // Lab entry and other nested shapes
    const order = await must("order", me.make("/lab-orders", { patient: id, tests: [test._id] }));
    const o = await must("collect", me.post(`/lab-orders/${order._id}/collect`));
    for (const results of [[null], ["x"], [1], [[]], [{ $ne: 1 }], "x", { test: 1 }]) note(`results ${JSON.stringify(results)}`, await me.patch(`/lab-orders/${order._id}/results`, { version: o.version, results }));
    for (const version of ["0", -1, null, { $gte: 0 }, 1.5]) note(`version ${JSON.stringify(version)}`, await me.patch(`/lab-orders/${order._id}/results`, { version, results: [] }));
    for (const body of ["{bad", "[]", "null", "5", "\"x\""]) note(`body ${body}`, await call(me.token, "POST", "/patients", body));
    for (const [method, path, body] of [
      ["POST", "/bills", { requestKey: uuid(), patient: id, services: [null] }], ["POST", "/bills", { requestKey: uuid(), patient: id, charges: [{ $ne: 1 }] }], ["POST", "/patients", { requestKey: uuid(), name: "Future baby", sex: "male", phone: "9000000000", dob: addDays(DAY, 1) }], ["POST", "/vitals", { requestKey: uuid(), patient: id, pulse: 1e9 }], ["POST", "/vitals", { requestKey: uuid(), patient: id, bpSys: 80, bpDia: 120 }],
      ["PATCH", `/patients/${id}/allergies`, { allergyStatus: "listed", allergies: [null] }], ["PATCH", "/org", { settings: { maxDiscountPct: 101 } }], ["PATCH", "/org", { settings: { maxDiscountPct: { $gt: 1 } } }], ["PUT", `/doctors/${doctor}/leaves`, { leaves: [{ date: "2026-02-30" }] }], ["PATCH", `/doctors/${doctor}`, { schedule: [{ day: 8, from: "09:00", to: "10:00" }] }], ["PATCH", `/doctors/${doctor}`, { slotMinutes: 0 }], ["POST", "/auth/login", { identifier: { $ne: null }, password: { $ne: null } }], ["POST", "/auth/refresh", { refreshToken: { $ne: null } }],
    ] as [string, string, object][]) note(`${method} ${path} ${JSON.stringify(body).slice(0, 60)}`, await call(me.token, method, path, body));
    same("nested and broken bodies are refused", seen.splice(0), []);

    // Fields a client must not set
    const sly = { requestKey: uuid(), name: "Sly person", sex: "male", ageYears: 50, phone: "9000000001", confirmDuplicate: true, uhid: "UH999999", org: String(orgA!._id), allergyStatus: "none_known", conditions: ["x"], _id: newId() };
    const made = await must("patient", me.post("/patients", sly));
    const stored = await Patient.findById(made._id).lean();
    check("a client cannot set the hospital, number or clinical fields", stored?.org.equals(orgB._id) && stored.uhid !== sly.uhid && stored.allergyStatus === "not_asked" && !stored.conditions.length);
    await me.patch(`/services/${service._id}`, { org: String(orgA!._id), pricePaise: 100 });
    expect("a record cannot be moved to another hospital", await me.patch(`/services/${service._id}`, { pricePaise: 100 }), 200);
    const priced = await must("bill", me.make("/bills", { patient: id, services: [{ service: service._id, qty: 1, unitPaise: 1, pricePaise: 1 }], totalPaise: 1 }));
    same("prices come from the server", priced.totalPaise, 100);
  }

  /** Every bill, every payment and every deposit, over both hospitals. */
  async function reconcile() {
    for (const org of [orgA!, orgB]) {
      const [bills, payments, stays] = await Promise.all([Bill.find({ org: org._id }).lean(), Payment.find({ org: org._id, status: "posted" }).lean(), Admission.find({ org: org._id }).lean()]);
      const total = <T>(items: T[], pick: (item: T) => number) => items.reduce((n, item) => n + pick(item), 0);
      const wrong = bills.filter((b) => {
        const lines = total(b.lines, (l) => l.totalPaise) + b.roundOffPaise;
        const mine = payments.filter((p) => p.bill?.equals(b._id));
        const net = total(mine, (p) => (p.kind === "refund" ? -p.amountPaise : p.amountPaise)) + b.depositAppliedPaise;
        return lines !== b.totalPaise || b.totalPaise - b.creditedPaise - net !== b.balancePaise || total(b.credits, (c) => c.amountPaise) !== b.creditedPaise;
      });
      same(`${org.name}: ${bills.length} bills minus payments equal the dues`, wrong.map((b) => b.billNo), []);
      const deposits = payments.filter((p) => p.admission);
      const held = total(stays, (a) => a.depositPaise) + total(bills, (b) => b.depositAppliedPaise);
      same(`${org.name}: deposits are all accounted for`, total(deposits, (p) => (p.kind === "refund" ? -p.amountPaise : p.amountPaise)), held);
      const due = total(bills.filter((b) => b.status === "issued"), (b) => Math.max(b.balancePaise, 0));
      const home = await (org === orgB ? ownerB : owner).get("/home/admin");
      same(`${org.name}: the admin home shows the same dues`, home.data.today.duePaise, due);
      const occupied = await Bed.find({ org: org._id, status: "occupied" }).lean();
      const active = stays.filter((a) => a.status !== "discharged");
      check(`${org.name}: beds in use match the admissions`, occupied.length === active.length && active.every((a) => occupied.some((b) => b._id.equals(a.bed) && b.admission?.equals(a._id))), [occupied.length, active.length]);
      same(`${org.name}: no batch is below zero`, await Batch.countDocuments({ org: org._id, qtyUnits: { $lt: 0 } }), 0);
      same(`${org.name}: nothing is left half done`, [await Sale.countDocuments({ org: org._id, state: "pending" }), await Payment.countDocuments({ org: org._id, status: "pending" })], [0, 0]);
    }
  }

  // Sections use their own patients, so they can run side by side.
  const parts = { access, clinicalText, publicPages, isolation, prescriptions, doses, labReports, queue, bedMoves, money, stock, badInput };
  await Promise.all(
    Object.entries(parts).map(async ([name, part]) => {
      try {
        await part();
      } catch (err) {
        check(`${name} ran to the end`, false, err instanceof Error ? err.message : String(err));
      }
    }),
  );
  await reconcile();
}

const started = Date.now();
main()
  .catch((err) => check("the check could run", false, err instanceof Error ? err.message : String(err)))
  .finally(async () => {
    await mongoose.disconnect();
    console.log(`\n${passed} passed, ${failures.length} failed in ${Math.round((Date.now() - started) / 1000)} s`);
    for (const name of failures) console.log(`  FAIL  ${name}`);
    process.exit(failures.length ? 1 : 0);
  });
