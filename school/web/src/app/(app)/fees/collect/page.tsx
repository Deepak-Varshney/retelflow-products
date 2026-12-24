import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptText, Search } from "lucide-react";
import { api, apiData } from "@/api/base";
import { ClaimWarning, CollectForm, ReprintButton } from "@/components/desk/two/collect-form";
import { PhoneLink, placeOf, say, Status } from "@/components/desk/two/shared";
import { StudentJump } from "@/components/desk/two/student-jump";
import { EmptyState, PageHeader, Panel } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, date, money, shortDate, time, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { FeeAccount, ReceiptRow } from "@/lib/types";

export const metadata: Metadata = { title: "Collect fees" };

async function TodaysReceipts({ today }: { today: string }) {
  const data = await apiData<Paged<ReceiptRow>>("/receipts", { items: [], total: 0, page: 1, limit: 10 }, { from: today, to: today, status: "posted", limit: 10 });
  if (!data.items.length) return <EmptyState icon={ReceiptText} title="No receipts yet today" text="Receipts you make will be listed here, ready to print again." />;
  return <ReceiptLines rows={data.items} showStudent />;
}

function ReceiptLines({ rows, showStudent }: { rows: ReceiptRow[]; showStudent?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--rule)]">
      {rows.map((r) => (
        <li key={r._id} className="flex items-center gap-3 py-1.5 pr-2 pl-4 lg:pl-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{showStudent ? r.student.name : r.number}</p>
            <p className="truncate text-xs text-muted-foreground">{showStudent ? `${r.number}, ${time(r.createdAt)}` : date(r.paidOn)}, {say(r.mode)}</p>
          </div>
          {r.status !== "posted" && <Status value={r.status} />}
          <span className="text-sm font-medium tabular-nums">{money(r.amountPaise)}</span>
          {r.status === "posted" ? <ReprintButton id={r._id} /> : <span className="size-8" />}
        </li>
      ))}
    </ul>
  );
}

export default async function CollectPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("payments", "create");
  const { student, on } = await searchParams;
  const today = todayIST();
  const paidOn = on && on <= today && on >= addDays(today, -30) ? on : today;
  const result = student ? await api<FeeAccount>(`/fees/account/${encodeURIComponent(student)}`, { query: { asOf: paidOn } }) : null;
  const account = result?.success ? result.data : null;
  const open = account?.invoices.filter((i) => i.balancePaise > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)) ?? [];
  const chosen = account ? { value: account.student._id, label: account.student.name, hint: placeOf(account.student) } : undefined;

  return (
    <>
      <PageHeader title="Collect fees" />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <Panel title="Student">
          <StudentJump key={account?.student._id ?? "none"} chosen={chosen} focus={!account} />
          {result && !result.success && <p role="alert" className="mt-3 text-sm text-destructive">{result.message}</p>}
          {account && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground">
              <span>{account.student.admissionNo}{account.guardian && `, ${account.guardian.name}`}</span>
              {account.guardian?.phone && <PhoneLink phone={account.guardian.phone} />}
            </div>
          )}
        </Panel>

        <Panel title={account ? "Dues" : "Received today"} flush className="lg:col-start-2 lg:row-span-2 lg:row-start-1 max-lg:order-3" action={account && can(me, "students") && <Link href={`/students/${account.student._id}`} className="text-sm text-primary hover:underline">Student record</Link>}>
          {!account && <TodaysReceipts today={today} />}
          {account && (
            <>
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-[var(--rule)] px-4 pb-4 lg:px-5">
                <p className="font-display text-3xl font-semibold tabular-nums">{money(account.balancePaise)}</p>
                {account.overduePaise > 0 ? <p className="text-sm text-destructive tabular-nums">{money(account.overduePaise)} is overdue</p> : <p className="text-sm text-muted-foreground">{account.balancePaise ? "Not overdue yet" : "All clear"}</p>}
              </div>
              {open.length > 0 && (
                <ul className="divide-y divide-[var(--rule)]">
                  {open.map((i) => (
                    <li key={i._id} className="px-4 py-3 lg:px-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">{i.title}</p>
                          <p className="text-xs text-muted-foreground">{i.number}, due {shortDate(i.dueDate)}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3"><Status value={i.status} /><span className="font-medium tabular-nums">{money(i.balancePaise)}</span></div>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                        {[...i.lines.map((l) => `${l.name} ${money(l.amountPaise - l.concessionPaise)}`), i.lateFeeDuePaise > 0 && `Late fee ${money(i.lateFeeDuePaise)}`, i.paidPaise > 0 && `Paid ${money(i.paidPaise)}`].filter(Boolean).join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <h3 className="border-t border-[var(--rule)] px-4 pt-4 pb-1 text-sm font-semibold lg:px-5">Receipts</h3>
              {account.receipts.length ? <ReceiptLines rows={account.receipts.slice(0, 8)} /> : <p className="px-4 pb-5 text-sm text-muted-foreground lg:px-5">No payments so far this year.</p>}
            </>
          )}
        </Panel>

        <section className="min-w-0 overflow-hidden rounded-xl border bg-card lg:sticky lg:top-20">
          {account ? (
            <>
              <ClaimWarning account={account} />
              <CollectForm key={account.student._id} account={account} today={today} paidOn={paidOn} />
            </>
          ) : (
            <EmptyState icon={Search} title="Find a student to begin" text="Type two letters, pick with the arrow keys and press Enter." />
          )}
        </section>
      </div>
    </>
  );
}
