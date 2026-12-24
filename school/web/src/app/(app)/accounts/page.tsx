import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, NotebookPen, Smile } from "lucide-react";
import { apiData } from "@/api/base";
import { BarList, MarginList, say, Status, StudentLine } from "@/components/desk/two/shared";
import { StudentJump } from "@/components/desk/two/student-jump";
import { ChartArea, EmptyState, LiveRefresh, PageHeader, Panel } from "@/components/kit";
import { CountUp } from "@/components/motion";
import { can } from "@/lib/can";
import { date, money, shortDate, time, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AccountsHome } from "@/lib/types";

export const metadata: Metadata = { title: "Accounts" };

const more = (href: string, text: string) => <Link href={href} className="inline-flex min-h-10 items-center text-sm lg:min-h-0 text-primary hover:underline">{text}</Link>;

export default async function AccountsPage() {
  const me = await requireAccess("payments");
  const home = await apiData<AccountsHome | null>("/home/accounts", null);
  if (!home) return <Panel><EmptyState title="The day book could not load" text="Refresh the page in a moment." /></Panel>;
  const count = home.todayByMode.reduce((sum, m) => sum + m.count, 0);

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Accounts" description={weekdayDate(home.date)} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="grid gap-4">
          {can(me, "payments", "create") && <Panel title="Collect fees"><StudentJump focus /></Panel>}

          <Panel title="Day book" flush action={more("/fees/receipts", "All receipts")}>
            <div className="grid gap-5 border-b border-[var(--rule)] px-4 pb-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-10 lg:px-5">
              <div>
                <p className="font-display text-4xl font-semibold"><CountUp value={home.todayPaise} format="money" /></p>
                <p className="mt-1 text-sm text-muted-foreground">received today, {count} {count === 1 ? "receipt" : "receipts"}</p>
                <p className="mt-3 text-sm tabular-nums">{money(home.monthPaise)} <span className="text-muted-foreground">this month</span></p>
              </div>
              {home.todayByMode.length > 0 && <BarList rows={home.todayByMode.map((m) => ({ key: m.mode, label: say(m.mode), value: m.amountPaise, text: money(m.amountPaise), hint: String(m.count) }))} />}
            </div>
            {home.recentReceipts.length ? (
              <MarginList
                rows={home.recentReceipts.map((r) => ({
                  key: r._id,
                  left: r.createdAt && r.paidOn === home.date ? time(r.createdAt) : shortDate(r.paidOn),
                  body: <Link href={`/print/receipt/${r._id}`} className="block hover:underline"><StudentLine student={r.student} /></Link>,
                  right: <span className="block text-right text-sm"><span className="block font-medium tabular-nums">{money(r.amountPaise)}</span><span className="text-xs text-muted-foreground">{r.status === "posted" ? say(r.mode) : <Status value={r.status} />}</span></span>,
                }))}
              />
            ) : <EmptyState icon={NotebookPen} title="The page is blank" text="The first receipt of the day will be written here." />}
          </Panel>

          {home.collectionTrend.length > 1 && (
            <Panel title="Collection by day"><ChartArea data={home.collectionTrend.map((d) => ({ label: shortDate(d.date), amount: d.amountPaise }))} series={[{ key: "amount", label: "Collected" }]} format="money" /></Panel>
          )}
        </div>

        <div className="grid gap-4">
          {can(me, "claims") && (
            <Panel title="UPI payments to confirm" flush action={home.claims.length > 0 && more("/fees/claims", "Check them")}>
              {home.claims.length ? (
                <ul className="divide-y divide-[var(--rule)]">
                  {home.claims.map((c) => (
                    <li key={c._id}><Link href="/fees/claims" className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted lg:px-5"><StudentLine student={c.student} /><span className="shrink-0 text-right"><span className="block font-medium tabular-nums">{money(c.amountPaise)}</span><span className="text-xs text-muted-foreground tabular-nums">{c.utr}</span></span></Link></li>
                  ))}
                </ul>
              ) : <EmptyState icon={BadgeCheck} title="Nothing waiting" text="Families' UPI payments appear here for you to match with the bank." />}
            </Panel>
          )}
          <Panel title="Dues" flush action={home.topDues.length > 0 && more("/fees/dues", "All dues")}>
            <dl className="grid grid-cols-2 border-b border-[var(--rule)] px-4 pb-4 lg:px-5">
              <div><dt className="text-xs text-muted-foreground">Outstanding</dt><dd className="font-display text-xl font-semibold tabular-nums">{money(home.outstandingPaise)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Overdue</dt><dd className="font-display text-xl font-semibold text-destructive tabular-nums">{money(home.overduePaise)}</dd></div>
            </dl>
            {home.topDues.length ? (
              <ul className="divide-y divide-[var(--rule)]">
                {home.topDues.map((d) => (
                  <li key={d.student._id}>
                    <Link href={can(me, "payments", "create") ? `/fees/collect?student=${d.student._id}` : "/fees/dues"} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted lg:px-5">
                      <StudentLine student={d.student} />
                      <span className="shrink-0 text-right"><span className="block font-medium tabular-nums">{money(d.balancePaise)}</span><span className="text-xs text-muted-foreground">{d.daysOverdue > 0 ? `${d.daysOverdue} days late` : `due ${date(d.oldestDueDate)}`}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={Smile} title="Everyone has paid" />}
          </Panel>
        </div>
      </div>
    </>
  );
}
