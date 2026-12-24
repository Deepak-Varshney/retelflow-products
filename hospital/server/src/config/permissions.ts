import { ACTIONS, BASE_RESOURCES, OWNER_KEY, type Action, type DefaultRole, type Permissions, type Resource } from "./actions";

export const RESOURCES: Resource[] = [
  ...BASE_RESOURCES,
  { key: "patients", label: "Patient details", group: "Front desk" },
  { key: "appointments", label: "Appointments and queue", group: "Front desk" },
  { key: "admissions", label: "Admissions", group: "Front desk" },
  { key: "beds", label: "Wards and beds", group: "Front desk" },
  { key: "clinical", label: "Patient charts", group: "Clinical" },
  { key: "all-patients", label: "Open any chart without a reason", group: "Clinical" },
  { key: "vitals", label: "Vitals", group: "Clinical" },
  { key: "consultations", label: "Consultations and prescriptions", group: "Clinical" },
  { key: "medication-orders", label: "Inpatient medicine orders", group: "Clinical" },
  { key: "doses", label: "Medicine doses given", group: "Clinical" },
  { key: "notes", label: "Progress and nursing notes", group: "Clinical" },
  { key: "discharge", label: "Discharge summary", group: "Clinical" },
  { key: "lab-orders", label: "Lab orders and samples", group: "Lab" },
  { key: "lab-results", label: "Lab results", group: "Lab" },
  { key: "lab-verify", label: "Verify lab reports", group: "Lab" },
  { key: "lab-tests", label: "Lab test list", group: "Lab" },
  { key: "medicines", label: "Medicines and stock", group: "Pharmacy" },
  { key: "purchases", label: "Suppliers and purchases", group: "Pharmacy" },
  { key: "sales", label: "Pharmacy sales and returns", group: "Pharmacy" },
  { key: "stock-reports", label: "Stock reports and H1 register", group: "Pharmacy" },
  { key: "charges", label: "Charges", group: "Money" },
  { key: "bills", label: "Bills", group: "Money" },
  { key: "payments", label: "Payments and deposits", group: "Money" },
  { key: "refunds", label: "Refunds", group: "Money" },
  { key: "discounts", label: "Discounts above the limit", group: "Money" },
  { key: "reports", label: "Business reports", group: "Money" },
  { key: "doctors", label: "Doctors and schedules", group: "Administration" },
  { key: "services", label: "Price list", group: "Administration" },
  { key: "access-log", label: "Patient access log", group: "Administration" },
];

export const ALL_PERMISSIONS: Permissions = Object.fromEntries(RESOURCES.map((r) => [r.key, [...ACTIONS]]));

const LETTERS: Record<string, Action> = { C: "create", R: "read", U: "update", D: "delete" };

/** Reads "patients:CRU clinical:R" into a permission set. */
const grant = (spec: string): Permissions =>
  Object.fromEntries(
    spec
      .trim()
      .split(/\s+/)
      .map((part) => part.split(":"))
      .map(([key, letters]) => [key, [...letters].map((letter) => LETTERS[letter])]),
  );

/** The first role is the owner: it always holds every permission and cannot be edited. */
export const DEFAULT_ROLES: DefaultRole[] = [
  { key: OWNER_KEY, name: "Owner", description: "Full access to everything", permissions: ALL_PERMISSIONS },
  {
    key: "admin",
    name: "Admin",
    description: "Runs the office: staff, setup, billing and reports. No patient charts",
    permissions: grant(`users:CRUD roles:CRUD settings:CRUD activity:CRUD patients:CRU doctors:CRU appointments:CRU admissions:CRU beds:CRUD
      lab-orders:R lab-tests:CRU medicines:CRU purchases:CR sales:R charges:CRUD bills:CRU payments:CR refunds:C discounts:U
      services:CRU reports:R stock-reports:R access-log:R`),
  },
  {
    key: "doctor",
    name: "Doctor",
    description: "Own patients: consultations, orders, rounds and discharge",
    permissions: grant(`patients:R clinical:RU doctors:R appointments:RU vitals:CRU consultations:CRU admissions:CRU beds:R medication-orders:CRU
      doses:R notes:CR discharge:CRU lab-orders:CRU lab-results:R lab-tests:R medicines:R charges:CR services:R`),
  },
  {
    key: "nurse",
    name: "Nurse",
    description: "Ward work: vitals, doses, notes and beds",
    permissions: grant(`patients:R clinical:RU doctors:R appointments:R vitals:CRU consultations:R admissions:R beds:RU medication-orders:R
      doses:CRU notes:CR discharge:R lab-orders:RU lab-results:R lab-tests:R medicines:R charges:CR services:R`),
  },
  {
    key: "reception",
    name: "Reception",
    description: "Registration, tokens, appointments, admissions and counter bills",
    permissions: grant("patients:CRU doctors:R appointments:CRU admissions:CRU beds:RU lab-orders:CRU lab-tests:R charges:CR bills:CR payments:CR services:R"),
  },
  {
    key: "billing",
    name: "Billing",
    description: "Charges, bills, payments and refunds",
    permissions: grant("patients:R doctors:R appointments:R admissions:R beds:R lab-orders:R lab-tests:R sales:R charges:CRUD bills:CRU payments:CR refunds:C services:R reports:R"),
  },
  {
    key: "pharmacist",
    name: "Pharmacist",
    description: "Medicine sales, stock and purchases",
    permissions: grant("patients:R doctors:R consultations:R admissions:R medication-orders:R medicines:CRU purchases:CRU sales:CRU charges:R bills:CR payments:CR stock-reports:R"),
  },
  {
    key: "lab",
    name: "Lab technician",
    description: "Samples and results",
    permissions: grant("patients:R doctors:R lab-orders:CRU lab-results:CRU lab-tests:RU services:R"),
  },
  {
    key: "pathologist",
    name: "Pathologist",
    description: "Verifies and revises lab reports",
    permissions: grant("patients:R doctors:R lab-orders:R lab-results:CRU lab-verify:RU lab-tests:CRU"),
  },
];
