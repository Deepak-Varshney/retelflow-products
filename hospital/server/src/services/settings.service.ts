import type { Types } from "mongoose";
import Org from "../models/org.model";
import { fail, text } from "../utils/http";

export type HospitalSettings = {
  registrationNo: string;
  drugLicenceNo: string;
  printHeader: string;
  printFooter: string;
  privacyNotice: string;
  /** Minutes after the slot time a patient may arrive and still keep the slot's place in the queue. */
  lateGraceMinutes: number;
  maxDiscountPct: number;
  labPayFirst: boolean;
  ipdMedicineTaxExempt: boolean;
  expiryAlertDays: number;
};

const SETTINGS: HospitalSettings = {
  registrationNo: "",
  drugLicenceNo: "",
  printHeader: "",
  printFooter: "",
  privacyNotice: "",
  lateGraceMinutes: 15,
  maxDiscountPct: 10,
  labPayFirst: false,
  ipdMedicineTaxExempt: true,
  expiryAlertDays: 90,
};

/** Product settings with their defaults. Unknown keys sent by a client are ignored. */
export const DEFAULT_SETTINGS: Record<string, unknown> = SETTINGS;

const TEXT_LIMITS = new Map([
  ["registrationNo", 60],
  ["drugLicenceNo", 60],
  ["printHeader", 300],
  ["printFooter", 300],
  ["privacyNotice", 2000],
]);
const NUMBERS = new Map([
  ["lateGraceMinutes", { label: "Late arrival grace", min: 0, max: 120 }],
  ["maxDiscountPct", { label: "Discount limit", min: 0, max: 100 }],
  ["expiryAlertDays", { label: "Expiry alert days", min: 1, max: 365 }],
]);

/** Checks a settings change and returns the merged result to store. Throws with a readable message when invalid. */
export function mergeSettings(current: Record<string, unknown>, changes: unknown): Record<string, unknown> {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) fail(400, "Settings are not valid");
  const next: Record<string, unknown> = { ...DEFAULT_SETTINGS, ...current };
  for (const [key, value] of Object.entries(changes)) {
    const number = NUMBERS.get(key);
    if (TEXT_LIMITS.has(key)) next[key] = text(value, TEXT_LIMITS.get(key));
    else if (number) {
      const n = text(value) === "" ? NaN : Number(value);
      if (!Number.isInteger(n) || n < number.min || n > number.max) fail(400, `${number.label} must be a whole number from ${number.min} to ${number.max}`);
      next[key] = n;
    } else if (key === "labPayFirst" || key === "ipdMedicineTaxExempt") {
      if (typeof value !== "boolean") fail(400, "Settings are not valid");
      next[key] = value;
    }
  }
  return next;
}

export async function hospitalSettings(org: Types.ObjectId): Promise<HospitalSettings> {
  const row = await Org.findById(org).select("settings").lean();
  return { ...SETTINGS, ...(row?.settings as Partial<HospitalSettings> | undefined) };
}
