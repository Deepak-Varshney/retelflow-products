import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CalendarCheck, ChevronRight } from "lucide-react";
import { api, apiData } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { DateFilter } from "@/components/kit/url-controls";
import { Problem } from "@/components/mobile/problem";
import { InkTick, RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { clock, nearDay } from "@/components/mobile/say";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { AttendanceCounts, DayLesson, Institution, SectionDayAttendance, TeacherHome } from "@/lib/types";

export const metadata: Metadata = { title: "Attendance" };

type Row = { key: string; href: string; mark: string; title: string; note: string; done: boolean };

const countText = (c: AttendanceCounts | null) => (c ? `${c.present + c.late} here, ${c.absent} absent` : "Marked");

export default async function TeacherAttendancePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { date } = await searchParams;
  const [, home] = await Promise.all([requireAccess("attendance"), api<TeacherHome>("/home/teacher")]);
  if (!home.success) return <Problem title="Attendance did not load" message={home.message} />;
  const today = home.data.date;
  const tasks = home.data.attendanceTasks;
  const link = (section: string, day: string, period: number) => `/teacher/attendance/sheet?section=${section}&date=${day}&period=${period}`;
  if (!date && tasks.length === 1 && !home.data.closedReason) redirect(link(tasks[0].section._id, today, tasks[0].period));

  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : today;
  let rows: Row[];
  if (day === today) {
    rows = tasks.map((t) => ({
      key: `${t.section._id}:${t.period}`,
      href: link(t.section._id, today, t.period),
      mark: t.period ? `P${t.period}` : "Day",
      title: t.subject ? `${t.section.label}, ${t.subject.name}` : t.section.label,
      note: t.saved ? countText(t.counts) : t.locked ? "Not marked in time" : "Not marked yet",
      done: t.saved,
    }));
  } else {
    const institution = await apiData<Institution | null>("/institution", null);
    if (institution?.attendanceMode === "period") {
      const lessons = await api<DayLesson[]>("/timetable/day", { query: { date: day, teacher: home.data.staff._id } });
      if (!lessons.success) return <Problem title="Attendance did not load" message={lessons.message} />;
      rows = lessons.data.map((l) => ({ key: `${l.section._id}:${l.period}`, href: link(l.section._id, day, l.period), mark: clock(l.start, true), title: `${l.section.label}, ${l.subject.name}`, note: l.attendanceTaken ? "Marked" : "Not marked", done: l.attendanceTaken }));
    } else {
      const days = await api<SectionDayAttendance[]>("/attendance/day", { query: { date: day } });
      if (!days.success) return <Problem title="Attendance did not load" message={days.message} />;
      rows = days.data.map((s) => ({ key: s.section._id, href: link(s.section._id, day, 0), mark: "Day", title: s.section.label, note: s.taken ? countText(s.counts) : "Not marked", done: s.taken > 0 }));
    }
  }

  return (
    <>
      <PageHeader title="Attendance" description={day === today ? "Choose a class to mark." : `${nearDay(day, today)}. Open a sheet to see it or ask for a correction.`}>
        <DateFilter fallback={today} label="Attendance date" />
      </PageHeader>
      {rows.length ? (
        <RuledPage className="max-w-3xl">
          {rows.map((row) => (
            <RuledRow key={row.key} href={row.href} mark={row.mark}>
              <Two top={row.title} bottom={row.note} />
              {row.done ? <InkTick className="h-6 w-7 shrink-0" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
            </RuledRow>
          ))}
        </RuledPage>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={CalendarCheck} title={(day === today && home.data.closedReason) || "No sheets for this day"} text="Classes you mark show here on school days." /></div>
      )}
    </>
  );
}
