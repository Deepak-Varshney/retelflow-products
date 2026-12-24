import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { apiData } from "@/api/base";
import { ClaimActions, CopyUtr } from "@/components/desk/two/claim-actions";
import { Status, StudentLine } from "@/components/desk/two/shared";
import { DataList, EmptyState, PageHeader, Pager, Segmented } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { PaymentClaim } from "@/lib/types";

export const metadata: Metadata = { title: "UPI payments" };

const none: Paged<PaymentClaim> = { items: [], total: 0, page: 1, limit: 25 };

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("claims");
  const { status, page } = await searchParams;
  const decide = can(me, "claims", "update") && can(me, "payments", "create");
  const waiting = status !== "confirmed" && status !== "rejected";
  // A confirmation cut off halfway stays in "confirming" and has to be finished from here.
  const [claims, stuck] = await Promise.all([
    apiData("/claims", none, { status: waiting ? "submitted" : status, page }),
    waiting ? apiData("/claims", none, { status: "confirming" }) : none,
  ]);
  const cards = [...stuck.items, ...claims.items];

  return (
    <>
      <PageHeader title="UPI payments" description="Families send a UTR after paying. Find it in the bank statement, then confirm." />
      <Segmented name="status" options={[{ value: "waiting", label: "Waiting" }, { value: "confirmed", label: "Confirmed" }, { value: "rejected", label: "Rejected" }]} className="mb-4" />
      {waiting && cards.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c._id} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <StudentLine student={c.student} />
                <p className="shrink-0 font-display text-2xl leading-none font-semibold tabular-nums">{money(c.amountPaise)}</p>
              </div>
              <CopyUtr utr={c.utr} />
              <p className="text-sm text-muted-foreground">Paid on {date(c.paidOn)}. Sent by {c.submittedBy}, {dateTime(c.createdAt)}</p>
              {decide && <div className="mt-auto"><ClaimActions claim={c} /></div>}
            </li>
          ))}
        </ul>
      )}
      {waiting && !cards.length && <div className="rounded-xl border bg-card"><EmptyState icon={BadgeCheck} title="Nothing waiting" text="New UPI payments from families will appear here." /></div>}
      {!waiting && (
        <DataList
          rows={claims.items}
          empty={<EmptyState title={status === "confirmed" ? "No confirmed payments yet" : "No rejected payments"} />}
          columns={[
            { key: "utr", label: "UTR", render: (c) => <span className="font-medium tabular-nums">{c.utr}</span> },
            { key: "student", label: "Student", render: (c) => <StudentLine student={c.student} /> },
            { key: "paid", label: "Paid on", render: (c) => date(c.paidOn) },
            { key: "amount", label: "Amount", align: "right", render: (c) => money(c.amountPaise) },
            { key: "end", label: status === "confirmed" ? "Receipt" : "Reason", className: "whitespace-normal", render: (c) => (c.receipt ? <Link href={`/print/receipt/${c.receipt}`} className="text-primary hover:underline">Open receipt</Link> : c.rejectReason) },
          ]}
          card={(c) => (
            <>
              <div className="flex items-start justify-between gap-3"><StudentLine student={c.student} /><span className="font-medium tabular-nums">{money(c.amountPaise)}</span></div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">UTR {c.utr}, {date(c.paidOn)}</p>
              <div className="mt-2 flex items-center justify-between gap-3 text-sm"><Status value={c.status} />{c.receipt ? <Link href={`/print/receipt/${c.receipt}`} className="flex min-h-11 items-center text-primary">Open receipt</Link> : <span className="text-muted-foreground">{c.rejectReason}</span>}</div>
            </>
          )}
        />
      )}
      <Pager {...claims} />
    </>
  );
}
