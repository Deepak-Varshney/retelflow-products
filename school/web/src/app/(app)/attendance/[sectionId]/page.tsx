import type { Metadata } from "next";
import Link from "next/link";
import { CalendarOff, ClipboardX } from "lucide-react";
import { api, apiData } from "@/api/base";
import { getInstitution } from "@/components/desk/one/data";
import { LinkButton } from "@/components/desk/one/fields";
import { RegisterSheet } from "@/components/desk/one/register-sheet";
import { DateFilter, EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AttendanceSheet, DayLesson } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Attendance sheet" };

export default async function SheetPage({ params, searchParams }: { params: Promise<{ sectionId: string }>; searchParams: Promise<Params> }) {
  const me = await requireAccess("attendance");
  const [{ sectionId }, query, institution] = await Promise.all([params, searchParams, getInstitution()]);
  const today = todayIST();
  const date = query.date ?? today;
  const byPeriod = institution.attendanceMode === "period";
  const lessons = byPeriod ? await apiData<DayLesson[]>("/timetable/day", [], { date, section: sectionId }) : [];
  const period = byPeriod ? Number(query.period) || (lessons.find((l) => !l.attendanceTaken) ?? lessons[0])?.period || 0 : 0;
  const result = byPeriod && !period ? null : await api<AttendanceSheet>("/attendance/sheet", { query: { section: sectionId, date, period } });
  const sheet = result?.success ? result.data : null;
  const editable = Boolean(sheet && can(me, "attendance", "update") && sheet.canEdit && !sheet.closedReason);

  return (
    <>
      <PageHeader title={sheet?.section.label ?? lessons[0]?.section.label ?? "Attendance sheet"} description={`${weekdayDate(date)}${sheet?.subject ? `, ${sheet.subject.name}` : ""}. ${sheet?.saved ? `Saved by ${sheet.takenBy ?? "the office"}, ${dateTime(sheet.takenAt)}` : "Not saved yet"}`}>
        <DateFilter fallback={today} />
        <LinkButton href={`/attendance?date=${date}`} variant="outline" size="lg">All classes</LinkButton>
      </PageHeader>
      {lessons.length > 0 && (
        <nav aria-label="Periods" className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
          {lessons.map((l) => (
            <Link key={l.period} href={`/attendance/${sectionId}?date=${date}&period=${l.period}`} replace aria-current={l.period === period ? "page" : undefined} className={cn("press shrink-0 rounded-lg border bg-card px-3 py-2 text-sm", l.period === period && "border-primary bg-brand-soft text-brand")}>
              <span className="block font-medium">{l.start} {l.subject.name}</span>
              <span className={cn("text-xs", l.attendanceTaken ? "text-success" : "text-warning")}>{l.attendanceTaken ? "Marked" : "Not marked"}</span>
            </Link>
          ))}
        </nav>
      )}
      {!sheet ? (
        <div className="rounded-xl border bg-card"><EmptyState icon={ClipboardX} title={result && !result.success ? result.message : "No lessons on this day"} text="Choose another date, or check the timetable." /></div>
      ) : sheet.closedReason ? (
        <div className="rounded-xl border bg-card"><EmptyState icon={CalendarOff} title={sheet.closedReason} text="No attendance is taken on this day." /></div>
      ) : sheet.students.length ? (
        <RegisterSheet key={`${sheet.section._id}:${sheet.date}:${sheet.period}:${sheet.version}`} sheet={sheet} editable={editable} />
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState title="No students in this section" text="Admit students or move them here first." /></div>
      )}
    </>
  );
}
