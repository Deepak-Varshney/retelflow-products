import Org from "../models/org.model";
import { clock, record, weekdays, whole, type Oid } from "../utils/hotel";
import { fail, paise, text } from "../utils/http";

export type HotelSettings = {
  legalName: string;
  invoicePrefix: string;
  roundToRupee: boolean;
  checkInTime: string;
  checkOutTime: string;
  weekendDays: number[];
  earlyCheckInPaise: number;
  lateCheckOutPaise: number;
  requireInspection: boolean;
  deskDiscountMaxBps: number;
  idRetentionDays: number;
  autoAuditTime: string | null;
  guestPage: { enabled: boolean; ordering: boolean; wifiName: string; wifiPassword: string; upiId: string; houseRules: string; breakfastTime: string };
};

const DEFAULTS: HotelSettings = {
  legalName: "",
  invoicePrefix: "INV",
  roundToRupee: true,
  checkInTime: "13:00",
  checkOutTime: "11:00",
  weekendDays: [5, 6],
  earlyCheckInPaise: 0,
  lateCheckOutPaise: 0,
  requireInspection: false,
  deskDiscountMaxBps: 1000,
  idRetentionDays: 400,
  autoAuditTime: null,
  guestPage: { enabled: true, ordering: true, wifiName: "", wifiPassword: "", upiId: "", houseRules: "", breakfastTime: "" },
};

/** Product settings with their defaults. Unknown keys sent by a client are ignored. */
export const DEFAULT_SETTINGS: Record<string, unknown> = DEFAULTS;

const flag = (value: unknown, label: string) => (typeof value === "boolean" ? value : fail(422, `${label} must be on or off.`));

function guestPage(value: unknown): HotelSettings["guestPage"] {
  const page = record(value);
  const upiId = text(page.upiId, 80);
  if (upiId && !/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/.test(upiId)) fail(422, "Enter a UPI ID such as hotel@bank.");
  return {
    enabled: flag(page.enabled, "Guest page"),
    ordering: flag(page.ordering, "Room service orders"),
    wifiName: text(page.wifiName, 60),
    wifiPassword: text(page.wifiPassword, 80),
    upiId,
    houseRules: text(page.houseRules, 2000),
    breakfastTime: text(page.breakfastTime, 80),
  };
}

const CHECKS: { [K in keyof HotelSettings]: (value: unknown) => HotelSettings[K] } = {
  legalName: (v) => text(v, 160),
  invoicePrefix: (v) => {
    const prefix = text(v, 10).toUpperCase();
    return /^[A-Z0-9]{1,4}$/.test(prefix) ? prefix : fail(422, "The invoice prefix must be 1 to 4 letters or numbers.");
  },
  roundToRupee: (v) => flag(v, "Rounding"),
  checkInTime: (v) => clock(v, "Check-in time"),
  checkOutTime: (v) => clock(v, "Check-out time"),
  weekendDays: weekdays,
  earlyCheckInPaise: (v) => paise(v, "Early check-in fee", { max: 1_000_000_00 }),
  lateCheckOutPaise: (v) => paise(v, "Late check-out fee", { max: 1_000_000_00 }),
  requireInspection: (v) => flag(v, "Room inspection"),
  deskDiscountMaxBps: (v) => whole(v, "Front desk discount limit", { max: 10_000 }),
  idRetentionDays: (v) => whole(v, "Days to keep guest IDs", { min: 366, max: 3650 }),
  autoAuditTime: (v) => (v === null || v === "" ? null : clock(v, "Automatic night audit time")),
  guestPage,
};

/** Checks a settings change and returns the merged result to store. Throws with a readable message when invalid. */
export function mergeSettings(current: Record<string, unknown>, changes: unknown): Record<string, unknown> {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) fail(400, "Settings are not valid");
  const known = Object.entries(changes)
    .filter(([key]) => Object.hasOwn(CHECKS, key))
    .map(([key, value]) => [key, CHECKS[key as keyof HotelSettings](value)]);
  return { ...DEFAULT_SETTINGS, ...current, ...Object.fromEntries(known) };
}

export async function hotelSettings(org: Oid): Promise<HotelSettings> {
  const saved = (await Org.findById(org, "settings").lean())?.settings as Partial<HotelSettings> | undefined;
  return { ...DEFAULTS, ...saved, guestPage: { ...DEFAULTS.guestPage, ...saved?.guestPage } };
}
