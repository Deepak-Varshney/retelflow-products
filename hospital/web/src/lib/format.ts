const TZ = "Asia/Kolkata";
type When = string | Date | null | undefined;

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, ...options });
  return (value: When) => {
    if (!value) return "-";
    // A plain calendar day has no time; read it as noon IST so it never shifts.
    const d = typeof value === "string" && value.length === 10 ? new Date(`${value}T12:00:00+05:30`) : new Date(value);
    return Number.isNaN(d.getTime()) ? "-" : f.format(d);
  };
};

export const date = formatter({ day: "numeric", month: "short", year: "numeric" });
export const shortDate = formatter({ day: "numeric", month: "short" });
export const weekdayDate = formatter({ weekday: "short", day: "numeric", month: "short" });
export const time = formatter({ hour: "numeric", minute: "2-digit", hour12: true });
export const dateTime = formatter({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Paise to rupees. Shows paise only when there are any. */
export function money(paise: number | null | undefined): string {
  const value = (paise ?? 0) / 100;
  return value.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });
}

/** "1,250.50" typed by a person to 125050 paise. Returns null when it is not an amount. */
export function toPaise(value: FormDataEntryValue | string | null): number | null {
  const clean = String(value ?? "").replace(/[₹,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

export const label = (value: string) => value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/** Rooms are typed as "106" or "Lab 2"; only a bare number needs the word. */
export const roomLabel = (room: string) => (/^\d/.test(room) ? `Room ${room}` : room);
