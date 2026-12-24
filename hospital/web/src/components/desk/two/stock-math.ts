import type { Batch } from "@/lib/types";

/** "2027-03-31" as "Mar 2027", the way a pack prints it. */
export const expiryText = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`));

/** "3/27", "0327" or "03/2027" as the last day of that month. */
export function readExpiry(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\s*[/.\-\s]\s*(\d{2}|\d{4})$/) ?? text.trim().match(/^(\d{2})(\d{2}|\d{4})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2].length === 2 ? `20${m[2]}` : m[2]);
  if (month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export const unitText = (count: number, unit: string) => `${count.toLocaleString("en-IN")} ${Math.abs(count) !== 1 && unit.length > 3 && !unit.endsWith("s") ? `${unit}s` : unit}`;

export const linePaise = (batch: Pick<Batch, "packMrpPaise" | "unitsPerPack">, units: number) => Math.round((batch.packMrpPaise * units) / batch.unitsPerPack);

export const usableBatches = (batches: Batch[], today: string) =>
  batches.filter((b) => b.qtyUnits > 0 && b.expiry >= today).sort((a, b) => a.expiry.localeCompare(b.expiry) || a.receivedAt.localeCompare(b.receivedAt));

/** First expiry first out, or only from the chosen batch. The server decides again when the sale is saved. */
export function allocate(batches: Batch[], units: number, today: string, chosen: string) {
  const parts: { batch: Batch; units: number }[] = [];
  let left = units;
  for (const batch of usableBatches(batches, today)) {
    if (left <= 0) break;
    if (chosen && batch._id !== chosen) continue;
    const take = Math.min(left, batch.qtyUnits);
    parts.push({ batch, units: take });
    left -= take;
  }
  return { parts, short: left };
}

/** A typed count: null when it is not a whole number of 1 or more. */
export const readCount = (text: string) => (/^\d{1,6}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null);
