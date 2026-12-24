import "server-only";
import { toPaise } from "@/lib/format";

export const seg = (value: string) => encodeURIComponent(String(value));
export const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
export const list = (form: FormData, name: string) => form.getAll(name).map(String).filter(Boolean);
export const ticked = (form: FormData, name: string) => Boolean(form.get(name));
export const whole = (value: unknown) => Math.max(0, Math.trunc(Number(value)) || 0);
export const refuse = (message: string) => ({ success: false as const, message });

/** An empty amount counts as zero. Returns null when it is not an amount. */
export const paiseOrZero = (value: unknown) => (String(value ?? "").trim() ? toPaise(String(value)) : 0);

/** Rows built in the browser travel as JSON in a hidden input. */
export function jsonRows(form: FormData, name: string): Record<string, unknown>[] {
  try {
    const rows: unknown = JSON.parse(field(form, name) || "[]");
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object") : [];
  } catch {
    return [];
  }
}
