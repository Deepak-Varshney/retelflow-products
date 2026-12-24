import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarOff, Users } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState } from "@/components/kit/layout";
import { Back } from "@/components/mobile/back";
import { Problem } from "@/components/mobile/problem";
import { AttendanceSheetView } from "@/components/teacher/attendance-sheet";
import type { Params } from "@/lib/base-types";
import { addDays, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AttendanceSheet } from "@/lib/types";

export const metadata: Metadata = { title: "Take attendance" };

export default async function AttendanceSheetPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { section, date = todayIST(), period = "0" } = await searchParams;
  if (!section) redirect("/teacher/attendance");
  const [me, result] = await Promise.all([requireAccess("attendance"), api<AttendanceSheet>("/attendance/sheet", { query: { section, date, period } })]);
  const today = todayIST();
  const back = date === today ? "/teacher" : `/teacher/attendance?date=${date}`;
  if (!result.success)
    return (
      <>
        <Back href={back}>{date === today ? "Today" : "Attendance"}</Back>
        <Problem title="This sheet did not load" message={result.message} />
      </>
    );
  const sheet = result.data;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <Back href={back}>{date === today ? "Today" : "Attendance"}</Back>
        <Link href={`/teacher/attendance?date=${addDays(today, -1)}`} className="press -mt-3 -mr-2 flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary lg:min-h-9">Earlier days</Link>
      </div>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-[1.6rem] leading-tight font-bold">{sheet.section.label}</h1>
        <p className="text-sm text-muted-foreground">{[weekdayDate(sheet.date), sheet.period > 0 && `period ${sheet.period}`, sheet.subject?.name].filter(Boolean).join(", ")}</p>
      </header>
      {sheet.closedReason ? (
        <div className="rounded-xl border bg-card"><EmptyState icon={CalendarOff} title={sheet.closedReason} text="There is no attendance to take on this day." /></div>
      ) : sheet.students.length ? (
        <AttendanceSheetView sheet={sheet} userId={me._id} />
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={Users} title="No students in this class yet" text="The office adds students to a class when they are admitted." /></div>
      )}
    </>
  );
}
