import type { CalendarEvent, StudentAttendance } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AttendanceCalendar, AttendanceRing } from "./attendance";
import { attendanceAdvice, percentText } from "./say";

/** The one figure, what it means, the month, and in period mode each subject. */
export function AttendanceView({ data, holidays }: { data: StudentAttendance; holidays?: CalendarEvent[] }) {
  const { counts, percent, minPercent, bySubject } = data;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
        <section className="flex items-center gap-4 rounded-xl border bg-card p-4 sm:gap-6 sm:p-5">
          <AttendanceRing percent={percent} minimum={minPercent} />
          <div className="min-w-0">
            <p className="font-medium text-pretty">{attendanceAdvice(percent, minPercent, counts.present + counts.late, counts.total, bySubject.length ? "lesson" : "day")}</p>
            <p className="mt-1.5 text-sm text-muted-foreground tabular-nums">{counts.present + counts.late} of {counts.total} attended. {counts.absent} absent, {counts.late} late, {counts.leave} on leave.</p>
          </div>
        </section>
        {bySubject.length > 0 && (
          <section className="overflow-hidden rounded-xl border bg-card">
            {bySubject.map((s) => (
              <div key={s.subject._id} className="border-b border-rule px-4 py-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium break-words">{s.subject.name}</span>
                  <span className={cn("shrink-0 text-sm tabular-nums", s.percent < minPercent ? "font-semibold text-destructive" : "text-muted-foreground")}>{s.attended} of {s.total}, {percentText(s.percent)}</span>
                </div>
                <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", s.percent < minPercent ? "bg-destructive" : "bg-primary")} style={{ width: `${s.percent}%` }} /></div>
              </div>
            ))}
          </section>
        )}
      </div>
      <section className="rounded-xl border bg-card p-3 sm:p-5">
        <AttendanceCalendar days={data.days} from={data.from} to={data.to} holidays={holidays} />
      </section>
    </div>
  );
}
