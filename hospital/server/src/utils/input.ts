import type { Request } from "express";
import { calendarDay, fail, text } from "./http";
import { daysBetween, today } from "./time";

/** Reads for request bodies that several product controllers need. */

export type Body = Record<string, unknown>;

export const asObject = (value: unknown): Body => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Body) : {});

export function asList(value: unknown, max: number, label: string): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return fail(400, `${label} is not valid`);
  if (value.length > max) fail(400, `${label}: at most ${max} are allowed`);
  return value;
}

/** Trimmed, non-empty, without repeats. */
export const textList = (value: unknown, max: number, length: number, label: string) => [
  ...new Set(
    asList(value, max, label)
      .map((item) => text(item, length))
      .filter(Boolean),
  ),
];

export function required(value: unknown, message: string, max = 500): string {
  return text(value, max) || fail(400, message);
}

export function whole(value: unknown, label: string, min: number, max: number): number {
  const n = text(value) === "" ? NaN : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} must be a whole number from ${min} to ${max}`);
  return n;
}

export function clockTime(value: unknown, label = "Time"): string {
  const time = text(value, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, `${label} is not valid`);
  return time;
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The moment of an IST day and clock time. */
export const momentOf = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

/** The key a form sends so that a repeated save is not done twice. */
export function requestKeyOf(value: unknown): string {
  const key = text(value, 60).toLowerCase();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key)) fail(400, "Reload the page and try again.");
  return key;
}

export function versionOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) fail(400, "Reload the page and try again.");
  return value as number;
}

export const CHANGED_ELSEWHERE = "This was changed on another device. Reload to see the latest.";

/** `from` and `to` of a list, both inclusive. A missing date means today. */
export function rangeOf(req: Request): { from: string; to: string } {
  const from = req.query.from ? calendarDay(req.query.from, "From date") : req.query.to ? calendarDay(req.query.to, "To date") : today();
  const to = req.query.to ? calendarDay(req.query.to, "To date") : from > today() ? from : today();
  const days = daysBetween(from, to);
  if (days < 0) fail(400, "The from date must be before the to date");
  if (days > 365) fail(400, "Choose a range of up to 366 days");
  return { from, to };
}

/** True when a write failed because `field` must be unique. */
export function isDuplicate(err: unknown, field?: string): boolean {
  const error = err as { code?: number; keyPattern?: Record<string, unknown> };
  return error?.code === 11000 && (!field || Boolean(error.keyPattern && field in error.keyPattern));
}

export const byUser = (req: Request) => ({ _id: req.user._id, name: req.user.name });
