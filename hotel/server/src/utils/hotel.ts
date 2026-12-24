import type { Types } from "mongoose";
import { fail, text } from "./http";

export { rupees } from "./money";

export type Oid = Types.ObjectId;
/** A plain (lean) record. */
export type Row<T> = T & { _id: Oid };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "24 Dec" */
export const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

export const nightsText = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

export const byId = <T extends { _id: Oid }>(rows: T[]) => new Map(rows.map((row) => [String(row._id), row]));

export const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

export const isDuplicate = (err: unknown) => (err as { code?: number } | null)?.code === 11000;

/** A whole number from user input, or the fallback when nothing was sent. */
export function whole(value: unknown, label: string, { min = 0, max = 1000, fallback }: { min?: number; max?: number; fallback?: number } = {}): number {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) return fail(422, `${label} must be a whole number from ${min} to ${max}.`);
  return n;
}

export function clock(value: unknown, label: string): string {
  const time = text(value, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(422, `${label} must be a time such as 13:00.`);
  return time;
}

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Weekday numbers, 0 is Sunday. */
export function weekdays(value: unknown): number[] {
  if (!Array.isArray(value)) return fail(422, "Choose the days of the week.");
  return [...new Set(value.map((day) => whole(day, "Day of the week", { max: 6 })))].sort((a, b) => a - b);
}

/** The body as a plain object, whatever was sent. */
export const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
