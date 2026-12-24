import {
  Activity, Banknote, BedDouble, BookOpen, BrushCleaning, CalendarRange, ChartColumn, ConciergeBell, CookingPot, DoorOpen, Globe, House, LayoutGrid, MoonStar,
  ReceiptText, Settings, ShieldCheck, Tags, UserCog, Users, Utensils, UtensilsCrossed, Wallet, Wrench, type LucideIcon,
} from "lucide-react";
import type { Me } from "./base-types";
import { can } from "./can";

export type NavItem = { label: string; href: string; icon: LucideIcon; group: string; resource?: string; roles?: string[] };

const DESK = ["owner", "manager", "front_desk"];

/** `roles` is used where the page is made for some roles, although more of them may read the data. */
export const NAV: NavItem[] = [
  { label: "Today", href: "/owner", icon: House, group: "Today", resource: "reports", roles: ["owner"] },
  { label: "Overview", href: "/overview", icon: House, group: "Today", resource: "reports", roles: ["manager"] },
  { label: "Front desk", href: "/front-desk", icon: ConciergeBell, group: "Today", resource: "stays", roles: ["front_desk"] },
  { label: "Accounts", href: "/accounts", icon: Wallet, group: "Today", resource: "payments", roles: ["accounts"] },

  { label: "Calendar", href: "/calendar", icon: CalendarRange, group: "Bookings", resource: "reservations", roles: DESK },
  { label: "Bookings", href: "/reservations", icon: BookOpen, group: "Bookings", resource: "reservations" },
  { label: "Guests", href: "/guests", icon: Users, group: "Bookings", resource: "guests" },
  { label: "Foreign guests", href: "/foreign-guests", icon: Globe, group: "Bookings", resource: "identity" },

  { label: "My rooms", href: "/housekeeping", icon: BrushCleaning, group: "Operations", resource: "housekeeping", roles: ["housekeeper"] },
  { label: "Room board", href: "/housekeeping/board", icon: LayoutGrid, group: "Operations", resource: "housekeeping", roles: [...DESK, "housekeeping_lead"] },
  { label: "Repairs", href: "/maintenance", icon: Wrench, group: "Operations", resource: "maintenance" },
  { label: "Requests", href: "/requests", icon: DoorOpen, group: "Operations", resource: "requests" },
  { label: "Kitchen", href: "/kitchen", icon: CookingPot, group: "Operations", resource: "orders", roles: ["kitchen"] },
  { label: "Orders", href: "/orders", icon: Utensils, group: "Operations", resource: "orders" },

  { label: "Payments", href: "/payments", icon: Banknote, group: "Money", resource: "payments" },
  { label: "Invoices", href: "/invoices", icon: ReceiptText, group: "Money", resource: "invoices" },
  { label: "Reports", href: "/reports", icon: ChartColumn, group: "Money", resource: "reports" },
  { label: "Night audit", href: "/night-audit", icon: MoonStar, group: "Money", resource: "audit" },

  { label: "Rooms", href: "/rooms", icon: BedDouble, group: "Setup", resource: "rooms", roles: ["owner", "manager"] },
  { label: "Rates", href: "/rates", icon: Tags, group: "Setup", resource: "rates", roles: DESK },
  { label: "Menu", href: "/menu", icon: UtensilsCrossed, group: "Setup", resource: "menu", roles: ["owner", "manager", "kitchen"] },

  { label: "Staff and logins", href: "/users", icon: UserCog, group: "Administration", resource: "users" },
  { label: "Roles", href: "/roles", icon: ShieldCheck, group: "Administration", resource: "roles" },
  { label: "Activity", href: "/activity", icon: Activity, group: "Administration", resource: "activity" },
  { label: "Settings", href: "/settings", icon: Settings, group: "Administration", resource: "settings" },
];

/** Up to four hrefs per role key for the phone bottom bar. The rest go under More. */
export const DOCK: Record<string, string[]> = {
  owner: ["/owner", "/calendar", "/reports", "/payments"],
  manager: ["/overview", "/calendar", "/housekeeping/board", "/reports"],
  front_desk: ["/front-desk", "/calendar", "/reservations", "/requests"],
  accounts: ["/accounts", "/payments", "/invoices", "/reports"],
  housekeeping_lead: ["/housekeeping/board", "/requests", "/maintenance"],
  housekeeper: ["/housekeeping", "/requests", "/maintenance"],
  maintenance: ["/maintenance", "/requests"],
  kitchen: ["/kitchen", "/orders", "/menu"],
};

/** Where "/" sends each role key. */
export const HOME: Record<string, string> = {
  owner: "/owner",
  manager: "/overview",
  front_desk: "/front-desk",
  accounts: "/accounts",
  housekeeping_lead: "/housekeeping/board",
  housekeeper: "/housekeeping",
  maintenance: "/maintenance",
  kitchen: "/kitchen",
};

export const visibleNav = (me: Pick<Me, "permissions" | "roleKey">) =>
  NAV.filter((item) => (!item.resource || can(me, item.resource)) && (!item.roles || item.roles.includes(me.roleKey)));

export function dockFor(me: Pick<Me, "permissions" | "roleKey">): NavItem[] {
  const items = visibleNav(me);
  const chosen = (DOCK[me.roleKey] ?? []).map((href) => items.find((item) => item.href === href)).filter((item) => item !== undefined);
  return (chosen.length ? chosen : items).slice(0, 4);
}

export const homeFor = (me: Pick<Me, "permissions" | "roleKey">) => HOME[me.roleKey] ?? visibleNav(me)[0]?.href ?? "/account";
