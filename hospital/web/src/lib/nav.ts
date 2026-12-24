import {
  Activity, BadgeCheck, BedDouble, Boxes, Building2, CalendarDays, ChartColumn, ClipboardList, ClipboardPlus, ConciergeBell, Eye, FileText, FlaskConical, Footprints,
  Gauge, HeartPulse, IndianRupee, LayoutTemplate, Microscope, Pill, ReceiptIndianRupee, Search, Settings, ShieldCheck, Stethoscope, Store, Syringe, Tags, TestTubes, Truck, UserCog, UserPlus, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Action, Me } from "./base-types";
import { can } from "./can";

type Who = Pick<Me, "permissions" | "roleKey">;
/** `when` is for screens that one View permission does not decide. It follows permissions, so custom roles work too. */
export type NavItem = { label: string; href: string; icon: LucideIcon; group: string; resource?: string; roles?: string[]; when?: (me: Who) => boolean };

/** Every "resource:action" listed is held. */
const has = (...needs: `${string}:${Action}`[]) => (me: Who) => needs.every((need) => can(me, need.slice(0, need.lastIndexOf(":")), need.slice(need.lastIndexOf(":") + 1) as Action));
const desk = has("bills:read", "appointments:read");

export const NAV: NavItem[] = [
  { label: "Hospital today", href: "/admin", icon: Gauge, group: "Front desk", when: has("reports:read", "doctors:update") },
  { label: "Reception", href: "/reception", icon: ConciergeBell, group: "Front desk", when: has("appointments:create") },
  { label: "Patients", href: "/patients", icon: Users, group: "Front desk", when: desk },
  { label: "New patient", href: "/patients/new", icon: UserPlus, group: "Front desk", when: has("patients:create") },
  { label: "Appointments", href: "/appointments", icon: CalendarDays, group: "Front desk", when: has("appointments:create") },
  { label: "Beds", href: "/beds", icon: BedDouble, group: "Front desk", when: has("beds:update") },
  { label: "Admissions", href: "/admissions", icon: ClipboardList, group: "Front desk", when: (me) => desk(me) && can(me, "admissions") },

  { label: "My queue", href: "/doctor", icon: Stethoscope, group: "Clinical", when: has("consultations:create") },
  { label: "Rounds", href: "/doctor/rounds", icon: Footprints, group: "Clinical", when: has("consultations:create", "clinical:read") },
  { label: "Results", href: "/doctor/results", icon: FlaskConical, group: "Clinical", when: has("consultations:create", "lab-results:read") },
  { label: "Templates", href: "/doctor/templates", icon: LayoutTemplate, group: "Clinical", when: has("consultations:create") },
  { label: "Ward now", href: "/nurse", icon: Syringe, group: "Clinical", when: has("doses:create") },
  { label: "Vitals", href: "/nurse/vitals", icon: HeartPulse, group: "Clinical", when: has("doses:create", "vitals:create") },
  { label: "Charts", href: "/chart", icon: Search, group: "Clinical", resource: "clinical" },

  { label: "Pharmacy", href: "/pharmacy", icon: Store, group: "Pharmacy", when: has("sales:create") },
  { label: "New sale", href: "/pharmacy/sale", icon: Pill, group: "Pharmacy", when: has("sales:create") },
  { label: "Sales", href: "/pharmacy/sales", icon: ReceiptIndianRupee, group: "Pharmacy", when: has("sales:read", "purchases:read") },
  { label: "Stock", href: "/pharmacy/stock", icon: Boxes, group: "Pharmacy", when: has("medicines:read", "purchases:read") },
  { label: "Purchases", href: "/pharmacy/purchases", icon: Truck, group: "Pharmacy", resource: "purchases" },
  { label: "Stock reports", href: "/pharmacy/reports", icon: ChartColumn, group: "Pharmacy", resource: "stock-reports" },

  { label: "Lab bench", href: "/lab", icon: Microscope, group: "Lab", when: has("lab-results:create") },
  { label: "Verify", href: "/lab/verify", icon: BadgeCheck, group: "Lab", when: has("lab-verify:update") },
  { label: "Lab orders", href: "/lab/orders", icon: TestTubes, group: "Lab", when: (me) => can(me, "lab-results", "create") || (can(me, "lab-orders", "create") && can(me, "appointments", "create")) },
  { label: "Test list", href: "/lab/tests", icon: FlaskConical, group: "Lab", when: has("lab-tests:update") },

  { label: "Billing", href: "/billing", icon: IndianRupee, group: "Money", when: has("bills:update") },
  { label: "New bill", href: "/billing/new", icon: ClipboardPlus, group: "Money", when: has("bills:create", "charges:create") },
  { label: "Bills", href: "/bills", icon: FileText, group: "Money", when: desk },
  { label: "Payments", href: "/payments", icon: Wallet, group: "Money", when: has("payments:read", "bills:update") },
  { label: "Reports", href: "/reports", icon: ChartColumn, group: "Money", resource: "reports" },

  { label: "Doctors", href: "/doctors", icon: Stethoscope, group: "Administration", when: has("doctors:update") },
  { label: "Wards and rates", href: "/wards", icon: Building2, group: "Administration", when: has("beds:create") },
  { label: "Price list", href: "/services", icon: Tags, group: "Administration", when: has("services:update") },
  { label: "Staff and logins", href: "/users", icon: UserCog, group: "Administration", resource: "users" },
  { label: "Roles", href: "/roles", icon: ShieldCheck, group: "Administration", resource: "roles" },
  { label: "Who opened charts", href: "/access-log", icon: Eye, group: "Administration", resource: "access-log" },
  { label: "Activity", href: "/activity", icon: Activity, group: "Administration", resource: "activity" },
  { label: "Settings", href: "/settings", icon: Settings, group: "Administration", resource: "settings" },
];

const OFFICE = ["/admin", "/beds", "/reports", "/patients"];

/** Up to four hrefs per role key for the phone bottom bar. The rest go under More. */
export const DOCK: Record<string, string[]> = {
  owner: OFFICE,
  admin: OFFICE,
  doctor: ["/doctor", "/doctor/rounds", "/doctor/results", "/chart"],
  nurse: ["/nurse", "/nurse/vitals", "/beds", "/chart"],
  reception: ["/reception", "/patients/new", "/appointments", "/beds"],
  billing: ["/billing", "/billing/new", "/bills", "/admissions"],
  pharmacist: ["/pharmacy", "/pharmacy/sale", "/pharmacy/stock", "/pharmacy/purchases"],
  lab: ["/lab", "/lab/orders", "/lab/tests"],
  pathologist: ["/lab/verify", "/lab/orders", "/lab/tests"],
};

/** Where "/" sends each role key. */
export const HOME: Record<string, string> = {
  owner: "/admin",
  admin: "/admin",
  doctor: "/doctor",
  nurse: "/nurse",
  reception: "/reception",
  billing: "/billing",
  pharmacist: "/pharmacy",
  lab: "/lab",
  pathologist: "/lab/verify",
};

export const visibleNav = (me: Who) =>
  NAV.filter((item) => (!item.resource || can(me, item.resource)) && (!item.roles || item.roles.includes(me.roleKey)) && (!item.when || item.when(me)));

export function dockFor(me: Who): NavItem[] {
  const items = visibleNav(me);
  const chosen = (DOCK[me.roleKey] ?? []).map((href) => items.find((item) => item.href === href)).filter((item) => item !== undefined);
  return (chosen.length ? chosen : items).slice(0, 4);
}

export const homeFor = (me: Who) => HOME[me.roleKey] ?? visibleNav(me)[0]?.href ?? "/account";
