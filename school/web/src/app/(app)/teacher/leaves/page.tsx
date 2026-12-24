import type { Metadata } from "next";
import { CalendarOff } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Segmented } from "@/components/kit/url-controls";
import { Problem } from "@/components/mobile/problem";
import { Block, Line, RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { leaveDays, plural, say } from "@/components/mobile/say";
import { LeaveRequest } from "@/components/teacher/leave-request";
import { ApplyLeave, CancelLeave } from "@/components/teacher/my-leave";
import type { Paged, Params } from "@/lib/base-types";
import { shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StaffDetail, StaffLeave, StudentLeave } from "@/lib/types";

export const metadata: Metadata = { title: "Leave" };

export default async function TeacherLeavesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { tab } = await searchParams;
  await requireAccess("leaves");
  return (
    <>
      <PageHeader title="Leave" />
      <Segmented name="tab" options={[{ value: "students", label: "Students' requests" }, { value: "mine", label: "My leave" }]} className="mb-4" />
      {tab === "mine" ? <Mine /> : <Students />}
    </>
  );
}

async function Students() {
  const result = await api<Paged<StudentLeave>>("/leaves/student", { query: { limit: 60 } });
  if (!result.success) return <Problem title="Leave requests did not load" message={result.message} />;
  const waiting = result.data.items.filter((l) => l.status === "pending");
  const past = result.data.items.filter((l) => l.status !== "pending");
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Block title={waiting.length ? `Waiting for you (${waiting.length})` : "Waiting for you"}>
        {waiting.length ? waiting.map((leave) => <LeaveRequest key={leave._id} leave={leave} />) : <EmptyState title="Nothing to decide" text="Requests from families of your own class come here." />}
      </Block>
      {past.length > 0 && (
        <Block title="Decided">
          {past.map((l) => (
            <Line key={l._id}>
              <Two top={l.student.name} bottom={`${leaveDays(l.from, l.to)}. ${l.reason}`} />
              <StatusBadge status={l.status} />
            </Line>
          ))}
        </Block>
      )}
    </div>
  );
}

async function Mine() {
  const [staff, leaves] = await Promise.all([api<StaffDetail>("/me/staff"), api<Paged<StaffLeave>>("/leaves/staff", { query: { mine: 1, limit: 60 } })]);
  if (!staff.success) return <Problem title="Your leave did not load" message={staff.message} />;
  if (!leaves.success) return <Problem title="Your leave did not load" message={leaves.message} />;
  const today = todayIST();
  const balances = staff.data.balances.filter((b) => b.allowed > 0 || b.used > 0);
  return (
    <div className="grid max-w-4xl gap-5">
      <section className="rounded-xl border bg-card p-4">
        <dl className="grid auto-cols-fr grid-flow-col gap-3">
          {balances.map((b) => (
            <div key={b.type} className="min-w-0">
              <dt className="truncate text-[0.8125rem] text-muted-foreground">{say(b.type)}</dt>
              <dd className="mt-0.5 leading-tight"><span className="font-display text-[1.75rem] font-bold tabular-nums">{b.allowed > 0 ? Math.max(0, b.allowed - b.used) : b.used}</span><span className="block text-xs text-muted-foreground">{b.allowed > 0 ? `left of ${b.allowed}` : "used"}</span></dd>
            </div>
          ))}
        </dl>
        <div className="mt-4"><ApplyLeave today={today} balances={staff.data.balances} /></div>
      </section>
      {leaves.data.items.length ? (
        <RuledPage>
          {leaves.data.items.map((l) => (
            <RuledRow key={l._id} mark={shortDate(l.from)}>
              <Two top={`${say(l.type)} leave, ${plural(l.days, "day")}`} bottom={<>{l.from !== l.to && `${leaveDays(l.from, l.to)}. `}{l.reason}{l.decisionNote && <span className="block">{l.decidedBy}: {l.decisionNote}</span>}</>} />
              <span className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={l.status} />
                {(l.status === "pending" || (l.status === "approved" && l.from > today)) && <CancelLeave id={l._id} />}
              </span>
            </RuledRow>
          ))}
        </RuledPage>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={CalendarOff} title="You have not asked for leave this year" /></div>
      )}
    </div>
  );
}
