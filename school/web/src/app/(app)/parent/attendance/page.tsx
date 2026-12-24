import type { Metadata } from "next";
import { api } from "@/api/base";
import { ApplyChildLeave, CancelChildLeave } from "@/components/family/child-leave";
import { FamilyScreen } from "@/components/family/screen";
import { AttendanceScreen } from "@/components/family/screens";
import { StatusBadge } from "@/components/kit/status-badge";
import { Block, Line, Two } from "@/components/mobile/ruled";
import { leaveDays } from "@/components/mobile/say";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StudentLeave, StudentRef } from "@/lib/types";

export const metadata: Metadata = { title: "Attendance" };

export default async function ParentAttendancePage({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  const me = await requireAccess("attendance");
  return (
    <FamilyScreen title="Attendance" wanted={query.student} parentPath="/parent/attendance" action={(student) => can(me, "leaves", "create") && <ApplyChildLeave student={student._id} name={student.name} today={todayIST()} />}>
      {(student) => (
        <div className="grid gap-6">
          <AttendanceScreen student={student} />
          {can(me, "leaves") && <Leaves student={student} />}
        </div>
      )}
    </FamilyScreen>
  );
}

async function Leaves({ student }: { student: StudentRef }) {
  const result = await api<Paged<StudentLeave>>("/leaves/student", { query: { student: student._id, limit: 30 } });
  if (result.success && !result.data.items.length) return null;
  const today = todayIST();
  return (
    <Block title="Leave requests" className="max-w-3xl">
      {result.success ? (
        result.data.items.map((l) => (
          <Line key={l._id}>
            <Two top={leaveDays(l.from, l.to)} bottom={<>{l.reason}{l.decisionNote && <span className="block">School: {l.decisionNote}</span>}</>} />
            <span className="flex shrink-0 flex-col items-end gap-1">
              <StatusBadge status={l.status} />
              {(l.status === "pending" || (l.status === "approved" && l.from > today)) && <CancelChildLeave id={l._id} />}
            </span>
          </Line>
        ))
      ) : (
        <p className="px-4 py-3.5 text-sm text-destructive">{result.message}</p>
      )}
    </Block>
  );
}
