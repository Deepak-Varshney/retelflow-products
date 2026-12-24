import { ACTIONS, BASE_RESOURCES, OWNER_KEY, type Action, type DefaultRole, type Permissions, type Resource } from "./actions";

export const RESOURCES: Resource[] = [
  ...BASE_RESOURCES,
  { key: "reservations", label: "Bookings and calendar", group: "Front desk" },
  { key: "stays", label: "Check-in, stays and check-out", group: "Front desk" },
  { key: "guests", label: "Guests", group: "Front desk" },
  { key: "identity", label: "Guest ID and foreigner reports", group: "Front desk" },
  { key: "audit", label: "Night audit", group: "Front desk" },
  { key: "folios", label: "Room bills and charges", group: "Money" },
  { key: "payments", label: "Payments", group: "Money" },
  { key: "discounts", label: "Discounts", group: "Money" },
  { key: "invoices", label: "Invoices and credit notes", group: "Money" },
  { key: "reports", label: "Reports", group: "Money" },
  { key: "housekeeping", label: "Housekeeping", group: "Operations" },
  { key: "maintenance", label: "Maintenance", group: "Operations" },
  { key: "requests", label: "Guest requests", group: "Operations" },
  { key: "menu", label: "Menu", group: "Operations" },
  { key: "orders", label: "Food orders", group: "Operations" },
  { key: "rooms", label: "Rooms and room types", group: "Setup" },
  { key: "rates", label: "Rates and plans", group: "Setup" },
];

export const ALL_PERMISSIONS: Permissions = Object.fromEntries(RESOURCES.map((r) => [r.key, [...ACTIONS]]));

const LETTERS: Record<string, Action> = { C: "create", R: "read", U: "update", D: "delete" };
const grant = (table: Record<string, string>): Permissions =>
  Object.fromEntries(Object.entries(table).map(([key, letters]) => [key, [...letters].map((letter) => LETTERS[letter])]));

/** The first role is the owner: it always holds every permission and cannot be edited. */
export const DEFAULT_ROLES: DefaultRole[] = [
  { key: OWNER_KEY, name: "Owner", description: "Full access to everything", permissions: ALL_PERMISSIONS },
  {
    key: "manager",
    name: "Manager",
    description: "Runs the hotel: bookings, bills, rates, staff and reports",
    permissions: grant({
      users: "CRU", roles: "R", settings: "RU", activity: "R", rooms: "CRUD", rates: "CRUD", reservations: "CRUD", stays: "CRUD", folios: "CRUD", payments: "CRUD",
      discounts: "CU", invoices: "CRD", guests: "CRU", identity: "CRUD", housekeeping: "CRU", maintenance: "CRUD", requests: "CRUD", menu: "CRUD", orders: "CRUD",
      audit: "CR", reports: "R",
    }),
  },
  {
    key: "front_desk",
    name: "Front desk",
    description: "Bookings, check-in, check-out, bills and payments",
    permissions: grant({
      rooms: "R", rates: "R", reservations: "CRUD", stays: "CRU", folios: "CRU", payments: "CR", discounts: "C", invoices: "CR", guests: "CRU", identity: "CRU",
      housekeeping: "RU", maintenance: "CR", requests: "CRU", menu: "R", orders: "CRU", audit: "CR",
    }),
  },
  {
    key: "accounts",
    name: "Accounts",
    description: "Payments, invoices, receivables and reports",
    permissions: grant({
      settings: "R", rooms: "R", rates: "R", reservations: "R", stays: "R", folios: "CRUD", payments: "CRUD", invoices: "CRD", guests: "R", audit: "R", reports: "R",
    }),
  },
  {
    key: "housekeeping_lead",
    name: "Housekeeping lead",
    description: "Assigns rooms, inspects them and follows up on repairs",
    permissions: grant({ rooms: "R", housekeeping: "CRU", maintenance: "CRU", requests: "CRU" }),
  },
  { key: "housekeeper", name: "Housekeeper", description: "Cleans the rooms given to them", permissions: grant({ housekeeping: "RU", maintenance: "CR", requests: "RU" }) },
  { key: "maintenance", name: "Maintenance", description: "Repairs, and blocks rooms that cannot be used", permissions: grant({ rooms: "R", maintenance: "CRU", requests: "RU" }) },
  { key: "kitchen", name: "Kitchen", description: "Food orders and the menu", permissions: grant({ menu: "CRU", orders: "CRUD" }) },
];
