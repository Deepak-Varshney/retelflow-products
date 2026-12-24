"use client";

import { useState } from "react";
import { Coffee } from "lucide-react";
import { WEEKDAYS, type Timetable, type TimetableEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Marker, RuledPage, RuledRow, Two } from "./ruled";
import { clock, toMinutes } from "./say";
import { SlideTabs } from "./slide-tabs";
import { roomLabel } from "@/lib/format";

/** One day at a time on a phone, the whole week from 768px. `by` picks what a lesson is called. */
export function TimetableView({ timetable, today, now, by }: { timetable: Timetable; today: number; now: number; by: "section" | "subject" }) {
  const days = WEEKDAYS.filter((d) => timetable.workingDays.includes(d.value));
  const [day, setDay] = useState(() => (days.some((d) => d.value === today) ? today : (days[0]?.value ?? 1)));
  const at = (weekday: number, period: number) => timetable.entries.find((e) => e.weekday === weekday && e.period === period);
  const top = (e: TimetableEntry) => (by === "section" ? e.section.label : e.subject.name);
  const bottom = (e: TimetableEntry) => (by === "section" ? e.subject.name : e.teacher.name);
  const periods = [...timetable.periods].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const isNow = (weekday: number, start: string, end: string) => weekday === today && now >= toMinutes(start) && now < toMinutes(end);

  return (
    <>
      <div className="md:hidden">
        <SlideTabs label="Day" value={String(day)} onChange={(v) => setDay(Number(v))} options={days.map((d) => ({ value: String(d.value), label: d.short, aria: d.label, dot: d.value === today }))} className="mb-4" />
        <div key={day} className="step-in [--from:0.5rem]">
          <RuledPage>
            {periods.map((p) => {
              const lesson = at(day, p.no);
              const current = isNow(day, p.start, p.end);
              return (
                <RuledRow key={`${p.no}:${p.start}`} mark={clock(p.start, true)} now={current} className={cn(p.isBreak && "min-h-9 text-muted-foreground")}>
                  {p.isBreak ? (
                    <span className="flex items-center gap-2 text-sm"><Coffee className="size-4" />{p.name}</span>
                  ) : lesson ? (
                    <>
                      <Two top={current ? <Marker>{top(lesson)}</Marker> : top(lesson)} bottom={bottom(lesson)} />
                      {lesson.room && <span className="shrink-0 text-[0.8125rem] text-muted-foreground">{roomLabel(lesson.room)}</span>}
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">Free</span>
                  )}
                </RuledRow>
              );
            })}
          </RuledPage>
        </div>
      </div>

      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full min-w-[44rem] table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-rule">
              <th className="w-20 border-r border-margin" aria-label="Period" />
              {days.map((d) => <th key={d.value} scope="col" className="px-3 py-2.5 text-left font-semibold">{d.value === today ? <Marker>{d.label}</Marker> : d.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={`${p.no}:${p.start}`} className="border-b border-rule last:border-b-0">
                <th scope="row" className="border-r border-margin px-2 py-2.5 text-right align-top font-normal text-muted-foreground tabular-nums">
                  {clock(p.start, true)}
                  {!p.isBreak && <span className="block text-xs">{clock(p.end, true)}</span>}
                </th>
                {p.isBreak ? (
                  <td colSpan={days.length} className="bg-muted/50 px-3 py-1.5 text-center text-xs text-muted-foreground">{p.name}</td>
                ) : (
                  days.map((d) => {
                    const lesson = at(d.value, p.no);
                    return (
                      <td key={d.value} className={cn("px-3 py-2.5 align-top", isNow(d.value, p.start, p.end) && "bg-marker/20")}>
                        {lesson && (
                          <>
                            <span className="block leading-snug font-medium break-words">{top(lesson)}</span>
                            <span className="block text-xs leading-snug break-words text-muted-foreground">{[bottom(lesson), lesson.room && roomLabel(lesson.room)].filter(Boolean).join(", ")}</span>
                          </>
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
