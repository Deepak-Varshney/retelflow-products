import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { load } from "@/components/desk/one/data";
import { DataList, DateFilter, EmptyState, LiveRefresh, PageHeader, Stat, StatusBadge } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { SectionDayAttendance } from "@/lib/types";

export const metadata: Metadata = { title: "Attendance" };

const share = (c: SectionDayAttendance["counts"]) => (c.total ? Math.round(((c.present + c.late) / c.total) * 100) : null);

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("attendance");
  const today = todayIST();
  const { date = today } = await searchParams;
  const days = await load<SectionDayAttendance[]>("/attendance/day", { date });
  const closed = days.length > 0 && days.every((d) => !d.expected);
  // Sheets still open come first; within each group the classes stay in register order.
  const rows = [...days].sort((a, b) => Number(a.taken >= a.expected) - Number(b.taken >= b.expected)).map((d) => ({ ...d, _id: d.section._id }));
  const sum = (key: "present" | "absent" | "late" | "leave" | "total") => days.reduce((n, d) => n + d.counts[key], 0);
  const total = { present: sum("present"), absent: sum("absent"), late: sum("late"), leave: sum("leave"), total: sum("total") };
  const open = days.filter((d) => d.taken < d.expected).length;
  const periods = days.some((d) => d.expected > 1);
  const state = (d: SectionDayAttendance) => (!d.expected ? <StatusBadge status="none">No sheet needed</StatusBadge> : d.taken >= d.expected ? <StatusBadge status="saved" tone="success">Marked</StatusBadge> : <StatusBadge status="open" tone="warning">{periods ? `${d.taken} of ${d.expected} periods` : "Not marked"}</StatusBadge>);

  return (
    <>
      {date === today && <LiveRefresh seconds={45} />}
      <PageHeader title="Attendance" description={`${weekdayDate(date)}${closed ? ". No classes on this day" : ""}`}><DateFilter fallback={today} /></PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={periods ? "Present, all periods" : "Present"} value={total.total ? `${share(total)}%` : "-"} hint={total.total ? `${total.present + total.late} of ${total.total}` : "Nothing marked yet"} tone="success" />
        <Stat label="Absent" value={total.absent} tone="danger" />
        <Stat label="Late" value={total.late} hint={`${total.leave} on leave`} />
        <Stat label="Sections to mark" value={open} hint={open ? `of ${days.filter((d) => d.expected).length}` : "All done"} tone={open ? "warning" : "success"} />
      </div>
      <DataList
        rows={rows}
        href={(d) => `/attendance/${d.section._id}?date=${date}`}
        empty={<EmptyState icon={ClipboardCheck} title="No sections yet" text="Sections appear here once they are added to the active year." />}
        columns={[
          { key: "section", label: "Section", render: (d) => d.section.label },
          { key: "teacher", label: "Class teacher", render: (d) => d.classTeacher?.name ?? "-" },
          { key: "state", label: "Sheet", render: state },
          { key: "present", label: "Present", align: "right", render: (d) => (d.counts.total ? d.counts.present + d.counts.late : "-") },
          { key: "absent", label: "Absent", align: "right", render: (d) => (d.counts.absent ? <span className="font-medium text-destructive">{d.counts.absent}</span> : d.counts.total ? 0 : "-") },
          { key: "late", label: "Late", align: "right", render: (d) => (d.counts.total ? d.counts.late : "-") },
          { key: "leave", label: "Leave", align: "right", render: (d) => (d.counts.total ? d.counts.leave : "-") },
          { key: "share", label: "%", align: "right", render: (d) => share(d.counts) ?? "-" },
        ]}
        card={(d) => (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="font-medium">{d.section.label}</p><p className="truncate text-sm text-muted-foreground tabular-nums">{d.counts.total ? `${d.counts.present + d.counts.late} present, ${d.counts.absent} absent` : (d.classTeacher?.name ?? "No class teacher")}</p></div>
            {state(d)}
          </div>
        )}
      />
    </>
  );
}
