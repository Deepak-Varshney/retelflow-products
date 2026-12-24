import {
  Activity, ArrowUpFromLine, Award, BadgeIndianRupee, BookOpen, Building2, Bus, CalendarCheck, CalendarDays, CalendarOff, ChartColumn,
  ClipboardCheck, FileBadge, FileText, GraduationCap, House, IdCard, Layers, Library, Megaphone, NotebookPen, PenLine, Receipt, Repeat2, ScanLine,
  Settings, ShieldCheck, Table2, UserCheck, UserCog, UserPlus, Users, WalletCards, type LucideIcon,
} from "lucide-react";
import type { Me } from "./base-types";
import { can } from "./can";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  group: string;
  resource?: string;
  roles?: string[];
  /** Built for one person's own record, so custom roles never see it. */
  personal?: boolean;
  home?: boolean;
};

const teacher = { roles: ["teacher"], personal: true };
const student = { roles: ["student"], personal: true };
const parent = { roles: ["parent"], personal: true };

export const NAV: NavItem[] = [
  { label: "Home", href: "/teacher", icon: House, group: "My day", resource: "attendance", ...teacher },
  { label: "Attendance", href: "/teacher/attendance", icon: CalendarCheck, group: "My day", resource: "attendance", ...teacher },
  { label: "Homework", href: "/teacher/homework", icon: NotebookPen, group: "My day", resource: "homework", ...teacher },
  { label: "Marks", href: "/teacher/marks", icon: PenLine, group: "My day", resource: "marks", ...teacher },
  { label: "Timetable", href: "/teacher/timetable", icon: Table2, group: "My classes", resource: "timetable", ...teacher },
  { label: "Students", href: "/teacher/class", icon: Users, group: "My classes", resource: "students", ...teacher },
  { label: "Remarks", href: "/teacher/remarks", icon: Award, group: "My classes", resource: "marks", ...teacher },
  { label: "Leave", href: "/teacher/leaves", icon: CalendarOff, group: "School", resource: "leaves", ...teacher },
  { label: "Notices", href: "/teacher/notices", icon: Megaphone, group: "School", resource: "notices", ...teacher },

  { label: "Home", href: "/student", icon: House, group: "My day", resource: "students", ...student },
  { label: "Timetable", href: "/student/timetable", icon: Table2, group: "My day", resource: "timetable", ...student },
  { label: "Homework", href: "/student/homework", icon: NotebookPen, group: "My day", resource: "homework", ...student },
  { label: "Results", href: "/student/results", icon: Award, group: "My record", resource: "exams", ...student },
  { label: "Attendance", href: "/student/attendance", icon: CalendarCheck, group: "My record", resource: "attendance", ...student },
  { label: "Fees", href: "/student/fees", icon: WalletCards, group: "My record", resource: "fees", ...student },
  { label: "Library", href: "/student/library", icon: Library, group: "School", resource: "library", ...student },
  { label: "Notices", href: "/student/notices", icon: Megaphone, group: "School", resource: "notices", ...student },

  { label: "Home", href: "/parent", icon: House, group: "My child", resource: "students", ...parent },
  { label: "Attendance", href: "/parent/attendance", icon: CalendarCheck, group: "My child", resource: "attendance", ...parent },
  { label: "Homework", href: "/parent/homework", icon: NotebookPen, group: "My child", resource: "homework", ...parent },
  { label: "Fees", href: "/parent/fees", icon: WalletCards, group: "My child", resource: "fees", ...parent },
  { label: "Results", href: "/parent/results", icon: Award, group: "My child", resource: "exams", ...parent },
  { label: "Timetable", href: "/parent/timetable", icon: Table2, group: "My child", resource: "timetable", ...parent },
  { label: "Child record", href: "/parent/child", icon: IdCard, group: "My child", resource: "students", ...parent },
  { label: "Notices", href: "/parent/notices", icon: Megaphone, group: "School", resource: "notices", ...parent },

  { label: "Home", href: "/principal", icon: House, group: "Today", resource: "reports", roles: ["admin", "principal"], home: true },
  { label: "Home", href: "/office", icon: House, group: "Today", resource: "enquiries", roles: ["office"], home: true },
  { label: "Home", href: "/accounts", icon: House, group: "Today", resource: "payments", roles: ["accounts"], home: true },
  { label: "Approvals", href: "/approvals", icon: ClipboardCheck, group: "Today", resource: "staff_attendance", roles: ["admin", "principal"] },
  { label: "Attendance", href: "/attendance", icon: CalendarCheck, group: "Today", resource: "attendance", roles: ["admin", "principal", "office"] },
  { label: "Staff attendance", href: "/staff-attendance", icon: UserCheck, group: "Today", resource: "staff_attendance", roles: ["admin", "principal", "office"] },
  { label: "Covers", href: "/substitutions", icon: Repeat2, group: "Today", resource: "timetable", roles: ["admin", "principal", "office"] },

  { label: "Enquiries", href: "/enquiries", icon: UserPlus, group: "People", resource: "enquiries", roles: ["admin", "principal", "office"] },
  { label: "Students", href: "/students", icon: GraduationCap, group: "People", resource: "students", roles: ["admin", "principal", "office", "accounts", "librarian"] },
  { label: "Staff", href: "/staff", icon: Users, group: "People", resource: "staff", roles: ["admin", "principal", "office", "accounts"] },

  { label: "Timetable", href: "/timetable", icon: Table2, group: "Learning", resource: "timetable", roles: ["admin", "principal", "office"] },
  { label: "Exams", href: "/exams", icon: PenLine, group: "Learning", resource: "exams", roles: ["admin", "principal", "office"] },
  { label: "Library", href: "/library", icon: Library, group: "Learning", resource: "library", roles: ["admin", "principal", "office", "librarian"] },

  { label: "Collect fees", href: "/fees/collect", icon: BadgeIndianRupee, group: "Fees", resource: "payments", roles: ["admin", "accounts"] },
  { label: "Dues", href: "/fees/dues", icon: WalletCards, group: "Fees", resource: "payments", roles: ["admin", "accounts", "principal"] },
  { label: "Invoices", href: "/fees/invoices", icon: FileText, group: "Fees", resource: "fees", roles: ["admin", "accounts", "principal"] },
  { label: "Receipts", href: "/fees/receipts", icon: Receipt, group: "Fees", resource: "payments", roles: ["admin", "accounts", "principal"] },
  { label: "UPI claims", href: "/fees/claims", icon: ScanLine, group: "Fees", resource: "claims", roles: ["admin", "accounts", "principal"] },
  { label: "Fee structures", href: "/fees/structures", icon: Layers, group: "Fees", resource: "fees", roles: ["admin", "accounts", "principal"] },

  { label: "Notices", href: "/notices", icon: Megaphone, group: "School", resource: "notices", roles: ["admin", "principal", "office", "accounts", "librarian"] },
  { label: "Calendar", href: "/calendar", icon: CalendarDays, group: "School", resource: "notices", roles: ["admin", "principal", "office"] },
  { label: "Transport", href: "/transport", icon: Bus, group: "School", resource: "transport", roles: ["admin", "principal", "office", "accounts"] },
  { label: "Certificates", href: "/certificates", icon: FileBadge, group: "School", resource: "certificates", roles: ["admin", "principal", "office", "accounts"] },
  { label: "Reports", href: "/reports", icon: ChartColumn, group: "School", resource: "reports", roles: ["admin", "principal", "office", "accounts"] },
  { label: "My leave", href: "/my-leave", icon: CalendarOff, group: "School", resource: "leaves", roles: ["principal", "office", "accounts", "librarian"] },

  { label: "Institution", href: "/setup/institution", icon: Building2, group: "Setup", resource: "settings", roles: ["admin", "principal"] },
  { label: "Academics", href: "/setup/academics", icon: BookOpen, group: "Setup", resource: "academics", roles: ["admin", "principal"] },
  { label: "Promotion", href: "/setup/promotion", icon: ArrowUpFromLine, group: "Setup", resource: "academics", roles: ["admin", "principal"] },
  { label: "Users", href: "/users", icon: UserCog, group: "Setup", resource: "users" },
  { label: "Roles", href: "/roles", icon: ShieldCheck, group: "Setup", resource: "roles" },
  { label: "Activity", href: "/activity", icon: Activity, group: "Setup", resource: "activity" },
  { label: "Settings", href: "/settings", icon: Settings, group: "Setup", resource: "settings" },
];

/** Up to four hrefs per role key for the phone bottom bar. The rest go under More. */
export const DOCK: Record<string, string[]> = {
  teacher: ["/teacher", "/teacher/attendance", "/teacher/homework", "/teacher/marks"],
  parent: ["/parent", "/parent/attendance", "/parent/homework", "/parent/fees"],
  student: ["/student", "/student/timetable", "/student/homework", "/student/results"],
  admin: ["/principal", "/attendance", "/approvals", "/students"],
  principal: ["/principal", "/attendance", "/approvals", "/students"],
  office: ["/office", "/enquiries", "/students", "/attendance"],
  accounts: ["/accounts", "/fees/collect", "/fees/dues", "/fees/receipts"],
  librarian: ["/library", "/students", "/notices", "/my-leave"],
};

/** Where "/" sends each role key. */
export const HOME: Record<string, string> = {
  admin: "/principal",
  principal: "/principal",
  office: "/office",
  accounts: "/accounts",
  librarian: "/library",
  teacher: "/teacher",
  student: "/student",
  parent: "/parent",
};

/** Built-in roles see the items named for them. A custom role sees every desk item its permissions allow, with one home. */
export function visibleNav(me: Pick<Me, "permissions" | "roleKey">): NavItem[] {
  const allowed = NAV.filter((item) => !item.resource || can(me, item.resource));
  if (HOME[me.roleKey]) return allowed.filter((item) => !item.roles || item.roles.includes(me.roleKey));
  const home = allowed.find((item) => item.home);
  return allowed.filter((item) => !item.personal && (!item.home || item === home));
}

export function dockFor(me: Pick<Me, "permissions" | "roleKey">): NavItem[] {
  const items = visibleNav(me);
  const chosen = (DOCK[me.roleKey] ?? []).map((href) => items.find((item) => item.href === href)).filter((item) => item !== undefined);
  return (chosen.length ? chosen : items).slice(0, 4);
}

export const homeFor = (me: Pick<Me, "permissions" | "roleKey">) => HOME[me.roleKey] ?? visibleNav(me)[0]?.href ?? "/account";
