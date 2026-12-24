import type { Metadata } from "next";
import { Users } from "lucide-react";
import { load } from "@/components/desk/one/data";
import { StaffDaySheet } from "@/components/desk/one/staff-day-sheet";
import { DateFilter, EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StaffDay } from "@/lib/types";

export const metadata: Metadata = { title: "Staff attendance" };

export default async function StaffAttendancePage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("staff_attendance");
  const today = todayIST();
  const { date = today } = await searchParams;
  const day = await load<StaffDay>("/staff-attendance", { date });
  return (
    <>
      <PageHeader title="Staff attendance" description={weekdayDate(date)}><DateFilter fallback={today} /></PageHeader>
      {day.rows.length ? (
        <StaffDaySheet key={`${day.date}:${day.version}`} day={day} editable={can(me, "staff_attendance", "update") && date <= today} />
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={Users} title="No staff on this day" text="Add staff members first, or choose a later date." /></div>
      )}
    </>
  );
}
