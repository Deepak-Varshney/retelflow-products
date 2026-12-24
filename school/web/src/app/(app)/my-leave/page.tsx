import type { Metadata } from "next";
import { CalendarPlus, Plane } from "lucide-react";
import { cancelLeave } from "@/actions/desk-staff";
import { api } from "@/api/base";
import { load } from "@/components/desk/one/data";
import { say } from "@/components/desk/one/fields";
import { LeaveForm } from "@/components/desk/one/leave-form";
import { REQUEST_TONES } from "@/components/desk/one/tones";
import { ConfirmButton, DataList, EmptyState, PageHeader, Pager, Stat, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StaffDetail, StaffLeave } from "@/lib/types";

export const metadata: Metadata = { title: "My leave" };

export default async function MyLeavePage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("leaves");
  const { page } = await searchParams;
  const record = await api<StaffDetail>("/me/staff");
  if (!record.success)
    return (
      <>
        <PageHeader title="My leave" />
        <div className="rounded-xl border bg-card"><EmptyState icon={Plane} title="Your login is not linked to a staff record" text="Ask the office to link it. Then you can apply for leave here." /></div>
      </>
    );
  const list = await load<Paged<StaffLeave>>("/leaves/staff", { mine: 1, page });
  const today = todayIST();
  const days = (l: StaffLeave) => `${shortDate(l.from)}${l.to !== l.from ? ` to ${shortDate(l.to)}` : ""}`;
  const cancel = (l: StaffLeave) => can(me, "leaves", "create") && (l.status === "pending" || (l.status === "approved" && l.from > today)) && <ConfirmButton action={cancelLeave.bind(null, l._id)} label="Cancel" confirmLabel="Cancel leave" title="Cancel this leave?" text={`${days(l)}. You will be expected at work.`} size="sm" successMessage="Leave cancelled" />;
  return (
    <>
      <PageHeader title="My leave" description="Days used and requests this year.">
        {can(me, "leaves", "create") && <LeaveForm today={today} balances={record.data.balances} trigger={<Button size="lg"><CalendarPlus />Apply for leave</Button>} />}
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {record.data.balances.filter((b) => b.allowed || b.used).map((b) => <Stat key={b.type} label={say(b.type)} value={b.type === "unpaid" ? b.used : Math.max(0, b.allowed - b.used)} hint={b.type === "unpaid" ? "days taken" : `left of ${b.allowed}`} />)}
      </div>
      <DataList
        rows={list.items}
        empty={<EmptyState icon={Plane} title="No leave requests yet" text="Your requests and their answers show here." />}
        columns={[
          { key: "days", label: "Days", render: (l) => <span className="font-medium">{days(l)}<span className="block text-xs font-normal text-muted-foreground">{l.days} {l.days === 1 ? "day" : "days"}</span></span> },
          { key: "type", label: "Type", render: (l) => say(l.type) },
          { key: "reason", label: "Reason", render: (l) => <span className="block max-w-md whitespace-normal">{l.reason}</span> },
          { key: "status", label: "Answer", render: (l) => <span className="block"><StatusBadge status={l.status} tone={REQUEST_TONES[l.status]} />{(l.decidedBy || l.decisionNote) && <span className="mt-1 block max-w-xs text-xs whitespace-normal text-muted-foreground">{[l.decidedBy, l.decisionNote].filter(Boolean).join(": ")}</span>}</span> },
          { key: "cancel", label: "", align: "right", render: cancel },
        ]}
        card={(l) => (
          <div>
            <div className="flex items-start justify-between gap-3"><div><p className="font-medium">{days(l)}</p><p className="text-sm text-muted-foreground">{say(l.type)}, {l.days} {l.days === 1 ? "day" : "days"}</p></div><StatusBadge status={l.status} tone={REQUEST_TONES[l.status]} /></div>
            <p className="mt-1 text-sm">{l.reason}</p>
            {l.decisionNote && <p className="mt-1 text-sm text-muted-foreground">{l.decidedBy}: {l.decisionNote}</p>}
            <div className="mt-2 empty:hidden">{cancel(l)}</div>
          </div>
        )}
      />
      <Pager {...list} />
    </>
  );
}
