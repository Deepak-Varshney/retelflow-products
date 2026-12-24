import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { load } from "@/components/desk/one/data";
import { DecideCorrection, DecideLeave } from "@/components/desk/one/decide";
import { choices, say } from "@/components/desk/one/fields";
import { Ledger, LedgerRow } from "@/components/desk/one/ledger";
import { REQUEST_TONES } from "@/components/desk/one/tones";
import { EmptyState, FilterSelect, LiveRefresh, PageHeader, Pager, Segmented, StatusBadge } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { shortDate, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AttendanceCorrection, StaffLeave } from "@/lib/types";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("leaves", "update");
  const { tab, status = "pending", page } = await searchParams;
  const corrections = can(me, "attendance", "update");
  const showCorrections = tab === "corrections" && corrections;
  const options = [{ value: "leave", label: "Staff leave" }, ...(corrections ? [{ value: "corrections", label: "Attendance corrections" }] : [])];

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Approvals" description="Approve or reject here. The person is told at once." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented name="tab" options={options} />
        <FilterSelect name="status" label="Waiting" options={choices(["approved", "rejected"])} />
      </div>
      {showCorrections ? <Corrections status={status} page={page} /> : <Leaves status={status} page={page} />}
    </>
  );
}

const Done = ({ status }: { status: string }) => (
  <div className="rounded-xl border bg-card"><EmptyState icon={CheckCircle2} title={status === "pending" ? "Nothing is waiting for you" : "Nothing here yet"} text={status === "pending" ? "New requests show up here by themselves." : undefined} /></div>
);

async function Leaves({ status, page }: { status: string; page?: string }) {
  const list = await load<Paged<StaffLeave>>("/leaves/staff", { status, page });
  if (!list.items.length) return <Done status={status} />;
  return (
    <>
      <Ledger>
        {list.items.map((l) => (
          <LedgerRow
            key={l._id}
            mark={<>{l.days}<span className="block text-xs leading-none font-normal text-muted-foreground">{l.days === 1 ? "day" : "days"}</span></>}
            title={<Link href={`/staff/${l.staff._id}`} className="hover:underline">{l.staff.name}</Link>}
            text={`${say(l.type)} leave, ${weekdayDate(l.from)}${l.to !== l.from ? ` to ${weekdayDate(l.to)}` : ""}`}
            action={l.status === "pending" ? <DecideLeave id={l._id} name={l.staff.name} lessons={l.lessonsToCover} /> : <StatusBadge status={l.status} tone={REQUEST_TONES[l.status]} />}
          >
            <p className="mt-1 text-sm">{l.reason}</p>
            {l.lessonsToCover > 0 && <p className="mt-1 text-sm font-medium text-warning">{l.lessonsToCover} {l.lessonsToCover === 1 ? "lesson" : "lessons"} to cover</p>}
            {l.status !== "pending" && <p className="mt-1 text-sm text-muted-foreground">{[l.decidedBy, l.decisionNote].filter(Boolean).join(": ")}</p>}
          </LedgerRow>
        ))}
      </Ledger>
      <Pager {...list} />
    </>
  );
}

async function Corrections({ status, page }: { status: string; page?: string }) {
  const list = await load<Paged<AttendanceCorrection>>("/attendance/corrections", { status, page });
  if (!list.items.length) return <Done status={status} />;
  return (
    <>
      <Ledger>
        {list.items.map((c) => (
          <LedgerRow
            key={c._id}
            mark={<span className="text-sm">{shortDate(c.date)}</span>}
            title={<Link href={`/students/${c.student._id}?tab=attendance`} className="hover:underline">{c.student.name}</Link>}
            text={`${c.student.section?.label ?? c.student.admissionNo}${c.period ? `, period ${c.period}` : ""}. Asked by ${c.requestedBy}`}
            action={c.status === "pending" ? <DecideCorrection id={c._id} /> : <StatusBadge status={c.status} tone={REQUEST_TONES[c.status]} />}
          >
            <p className="mt-1 text-sm">Change <span className="font-medium">{say(c.from).toLowerCase()}</span> to <span className="font-medium">{say(c.to).toLowerCase()}</span>. {c.reason}</p>
          </LedgerRow>
        ))}
      </Ledger>
      <Pager {...list} />
    </>
  );
}
