import type { AttendanceStatus, StudentAttendance } from "@/lib/types";
import { cn } from "@/lib/utils";

const MARK: Record<AttendanceStatus, { letter: string; look: string }> = {
  present: { letter: "P", look: "text-success" },
  late: { letter: "L", look: "bg-warning/14 text-warning" },
  absent: { letter: "A", look: "bg-destructive/12 font-semibold text-destructive" },
  leave: { letter: "V", look: "bg-info/12 text-info" },
};
const WORST: AttendanceStatus[] = ["absent", "leave", "late", "present"];
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/** One small calendar per month, newest first. With several periods a day, the day shows its worst mark. */
export function AttendanceMonths({ days }: { days: StudentAttendance["days"] }) {
  const byDay = new Map<string, AttendanceStatus[]>();
  for (const d of days) byDay.set(d.date, [...(byDay.get(d.date) ?? []), d.status]);
  const months = [...new Set(days.map((d) => d.date.slice(0, 7)))].sort().reverse();
  if (!months.length) return <p className="text-sm text-muted-foreground">No attendance is marked yet.</p>;
  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {months.map((month) => {
          const first = new Date(`${month}-01T00:00:00Z`);
          const blanks = (first.getUTCDay() + 6) % 7;
          const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
          return (
            <section key={month}>
              <h3 className="mb-2 text-sm font-medium">{monthName.format(first)}</h3>
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="text-muted-foreground">{d}</span>)}
                {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length }, (_, i) => {
                  const day = `${month}-${String(i + 1).padStart(2, "0")}`;
                  const marks = byDay.get(day);
                  const status = marks && WORST.find((s) => marks.includes(s));
                  return (
                    <span key={day} title={marks ? `${day}: ${marks.join(", ")}` : day} className={cn("grid h-9 content-center rounded-md leading-tight tabular-nums", status ? MARK[status].look : "text-muted-foreground/60")}>
                      <span>{i + 1}</span>
                      {status && <span className="text-[0.65rem]">{MARK[status].letter}</span>}
                    </span>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">P present, A absent, L late, V on leave</p>
    </>
  );
}
