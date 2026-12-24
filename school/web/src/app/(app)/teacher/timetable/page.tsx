import type { Metadata } from "next";
import { Table2 } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Problem } from "@/components/mobile/problem";
import { nowMinutes, plural, weekdayOf } from "@/components/mobile/say";
import { TimetableView } from "@/components/mobile/timetable-view";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Timetable } from "@/lib/types";

export const metadata: Metadata = { title: "Timetable" };

export default async function TeacherTimetablePage() {
  const me = await requireAccess("timetable");
  const result = await api<Timetable>("/timetable", { query: { teacher: me.linkedTo } });
  if (!result.success) return <Problem title="Your timetable did not load" message={result.message} />;
  const count = result.data.entries.length;
  return (
    <>
      <PageHeader title="Timetable" description={count ? `${plural(count, "lesson")} a week. Covers for a day show on Home.` : undefined} />
      {count ? <TimetableView timetable={result.data} today={weekdayOf(todayIST())} now={nowMinutes()} by="section" /> : <div className="rounded-xl border bg-card"><EmptyState icon={Table2} title="No lessons yet" text="Your lessons show here when the office sets the timetable." /></div>}
    </>
  );
}
