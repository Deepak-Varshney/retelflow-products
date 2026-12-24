import { fail, text } from "./http";

/** A whole or half number inside a range. */
export function amount(value: unknown, label: string, { min = 0, max = 1000, fallback }: { min?: number; max?: number; fallback?: number } = {}): number {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) return fail(400, `${label} must be between ${min} and ${max}`);
  return n;
}

export function whole(value: unknown, label: string, options: { min?: number; max?: number; fallback?: number } = {}): number {
  const n = amount(value, label, options);
  if (!Number.isInteger(n)) fail(400, `${label} must be a whole number`);
  return n;
}

export const clock = (value: unknown, label: string): string => {
  const time = text(value, 5);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : fail(400, `${label} is not a valid time`);
};

export const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export const required = (value: unknown, label: string, max = 120): string => text(value, max) || fail(400, `${label} is required`);

/** A JSON object, or an empty one. */
export const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

export function rowsOf(value: unknown, label: string, max: number): Record<string, unknown>[] {
  if (!Array.isArray(value)) return fail(400, `${label} is not valid`);
  if (value.length > max) fail(400, `${label} has too many rows`);
  return value.map(record);
}
