"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ATTENDANCE_STATUSES, type AttendanceStatus, type CalendarEvent, type StudentAttendance } from "@/lib/types";
import { cn } from "@/lib/utils";
import { longDay, percentText, say, weekdayOf } from "./say";

/** Attendance as a ring, with a notch at the minimum the institution asks for. */
export function AttendanceRing({ percent, minimum, size = "size-28" }: { percent: number | null; minimum: number; size?: string }) {
  const low = percent !== null && percent < minimum;
  return (
    <div className={cn("relative grid shrink-0 place-items-center", size)} role="img" aria-label={percent === null ? "No attendance yet" : `${percentText(percent)} attendance. The minimum is ${minimum}%.`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-muted" />
        <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray={`${percent ?? 0} 100`} className={cn("transition-[stroke-dasharray] duration-500 ease-arrive", low ? "stroke-destructive" : "stroke-primary", !percent && "opacity-0")} />
        <line x1="86" x2="98" y1="50" y2="50" strokeWidth="2.5" className="stroke-foreground" transform={`rotate(${minimum * 3.6} 50 50)`} />
      </svg>
      <span className="font-display text-[1.6rem] leading-none font-bold tabular-nums">{percent === null ? "-" : `${Math.round(percent)}%`}</span>
    </div>
  );
}

const RANK: Record<AttendanceStatus, number> = { present: 0, late: 1, leave: 2, absent: 3 };
const CELL: Record<AttendanceStatus, string> = {
  present: "bg-success/14 text-success",
  late: "bg-warning/18 text-warning",
  leave: "bg-info/16 text-info",
  absent: "bg-destructive text-card",
};

/** A month of days. In period mode a day shows its worst mark, and the lessons appear when it is tapped. */
export function AttendanceCalendar({ days, from, to, holidays = [] }: { days: StudentAttendance["days"]; from: string; to: string; holidays?: CalendarEvent[] }) {
  const [month, setMonth] = useState(to.slice(0, 7));
  const [back, setBack] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const byDay = new Map<string, StudentAttendance["days"]>();
  for (const d of days) byDay.set(d.date, [...(byDay.get(d.date) ?? []), d]);

  const [year, number] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const lead = weekdayOf(`${month}-01`) - 1;
  const go = (step: 1 | -1) => {
    const next = new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7);
    setBack(step < 0);
    setMonth(next);
    setPicked(null);
  };
  const title = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const arrow = "press grid size-11 cursor-pointer place-items-center rounded-full disabled:opacity-30 lg:hover:bg-muted";
  const shown = picked ? byDay.get(picked) : undefined;
  const holiday = (day: string) => holidays.find((h) => h.kind === "holiday" && day >= h.from && day <= h.to);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => go(-1)} disabled={month <= from.slice(0, 7)} aria-label="Previous month" className={arrow}><ChevronLeft className="size-5" /></button>
        <h3 className="text-[1.05rem] font-semibold" aria-live="polite">{title}</h3>
        <button type="button" onClick={() => go(1)} disabled={month >= to.slice(0, 7)} aria-label="Next month" className={arrow}><ChevronRight className="size-5" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="pb-1">{d}</span>)}
      </div>
      <div key={month} className={cn("step-in grid min-h-[17.5rem] grid-cols-7 content-start gap-1", back && "[--from:-1.25rem]")}>
        {Array.from({ length }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`;
          const marks = byDay.get(day);
          const worst = marks?.reduce((a, b) => (RANK[b.status] > RANK[a.status] ? b : a)).status;
          const off = holiday(day);
          const style = i === 0 ? { gridColumnStart: lead + 1 } : undefined;
          const shape = "relative grid h-11 place-items-center rounded-lg text-sm tabular-nums";
          if (!worst && !off) return <span key={day} style={style} className={cn(shape, "text-muted-foreground/70")}>{i + 1}</span>;
          return (
            <button key={day} type="button" style={style} aria-label={`${longDay(day)}, ${worst ? say(worst) : off!.title}`} aria-pressed={picked === day} onClick={() => setPicked(picked === day ? null : day)} className={cn(shape, "press cursor-pointer font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", worst ? CELL[worst] : "border border-dashed border-input text-muted-foreground", picked === day && "ring-2 ring-foreground")}>
              {i + 1}
              {worst === "late" && <span aria-hidden className="absolute bottom-1 h-0.5 w-3 rounded-full bg-current" />}
              {worst === "leave" && <span aria-hidden className="absolute bottom-1 size-1 rounded-full bg-current" />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 min-h-10 border-t border-rule pt-3 text-sm" aria-live="polite">
        {picked ? (
          <div className="grid gap-1">
            <p className="font-medium">{longDay(picked)}{holiday(picked) && `, ${holiday(picked)!.title}`}</p>
            {shown?.map((d) => <p key={d.period} className="text-muted-foreground">{d.subject ? `${d.subject.name}: ` : ""}{say(d.status)}{d.note && `. ${d.note}`}</p>)}
          </div>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {ATTENDANCE_STATUSES.map((s) => <li key={s} className="flex items-center gap-1.5"><span className={cn("size-3 rounded-[4px]", CELL[s])} />{s === "leave" ? "On leave" : say(s)}</li>)}
            {holidays.length > 0 && <li className="flex items-center gap-1.5"><span className="size-3 rounded-[4px] border border-dashed border-input" />Holiday</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
