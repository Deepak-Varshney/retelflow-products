import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, HandCoins, ReceiptText } from "lucide-react";
import { api } from "@/api/base";
import { DataBars } from "@/components/desk/two/data-bars";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { CountUp } from "@/components/motion";
import { RoomTag } from "@/components/hotel/room-tag";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, money, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type AccountsHome } from "@/lib/types";

export const metadata: Metadata = { title: "Accounts" };

const go = (href: string, text: string) => <Link href={href} className="flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline lg:min-h-8">{text}<ArrowRight className="size-3.5" /></Link>;

export default async function AccountsPage() {
  const me = await requireAccess("payments");
  const result = await api<AccountsHome>("/home/accounts");
  if (!result.success) throw new Error(result.message);
  const home = result.data;
  const refunds = home.toRefund.reduce((sum, r) => sum + r.amountPaise, 0);
  const dues = home.dueToday.reduce((sum, r) => sum + Math.max(0, r.balancePaise), 0);

  return (
    <>
      <PageHeader title="Accounts" description={`Business day ${weekdayDate(home.businessDate)}`}>
        {can(me, "reports") && <Button variant="outline" nativeButton={false} render={<Link href="/reports?tab=collections" />}>Collections report</Button>}
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel title="Collected today" className="lg:col-span-7" action={go(`/payments?from=${home.businessDate}&to=${home.businessDate}`, "All entries")}>
          <p className="text-4xl leading-none font-semibold"><CountUp value={home.netPaise} format="money" /></p>
          <p className="mt-1.5 mb-5 text-sm text-muted-foreground">After refunds. Pay-later amounts are not counted until they are received.</p>
          {home.collected.length ? (
            <DataBars rows={home.collected.map((c) => ({ key: c.method, label: LABELS[c.method], value: c.inPaise - c.outPaise, text: money(c.inPaise - c.outPaise), hint: c.outPaise ? `${money(c.inPaise)} in, ${money(c.outPaise)} returned` : undefined }))} />
          ) : (
            <p className="text-sm text-muted-foreground">No money recorded yet today.</p>
          )}
        </Panel>

        <div className="grid content-start gap-4 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
          <MoneyLink href="/payments?view=later" label="Pay later, not received" value={home.receivables.totalPaise} hint={home.receivables.count ? `${home.receivables.count} open${home.receivables.oldest ? `, oldest ${date(home.receivables.oldest)}` : ""}` : "Nothing outstanding"} />
          <MoneyLink href="#due" label="Due from rooms leaving today" value={dues} hint={`${home.dueToday.length} ${home.dueToday.length === 1 ? "room" : "rooms"}`} />
          <MoneyLink href="#refund" label="To return to guests" value={refunds} hint={`${home.toRefund.length} ${home.toRefund.length === 1 ? "booking" : "bookings"}`} />
        </div>

        <Panel title={<span id="due">Due today</span>} flush className="lg:col-span-6">
          {!home.dueToday.length ? <EmptyState icon={HandCoins} title="Nothing due today" text="Every room leaving today is settled." /> : (
            <ul className="divide-y border-t">
              {home.dueToday.map((s) => (
                <li key={s._id}>
                  <Link href={`/stays/${s._id}`} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted lg:px-5">
                    <RoomTag number={s.room.number} state={s.room.state} size="sm" />
                    <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{s.guest.name}</span><span className="block truncate text-xs text-muted-foreground">{s.groupName || s.reservationNumber}</span></span>
                    <span className="text-sm font-semibold tabular-nums">{money(s.balancePaise)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={<span id="refund">To refund</span>} flush className="lg:col-span-6">
          {!home.toRefund.length ? <EmptyState icon={HandCoins} title="No refunds waiting" text="Money left over after a cancellation shows here." /> : (
            <ul className="divide-y border-t">
              {home.toRefund.map((r) => (
                <li key={r.folio}>
                  <Link href={`/folios/${r.folio}`} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted lg:px-5">
                    <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{r.guestName}</span><span className="text-xs text-muted-foreground">{r.reservationNumber}</span></span>
                    <span className="text-sm font-semibold tabular-nums">{money(r.amountPaise)}</span>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent invoices" flush className="lg:col-span-12" action={can(me, "invoices") && go("/invoices", "All invoices")}>
          {!home.recentInvoices.length ? <EmptyState icon={ReceiptText} title="No invoices yet" text="An invoice is made when a guest checks out." /> : (
            <ul className="divide-y border-t">
              {home.recentInvoices.map((i) => (
                <li key={i._id}>
                  <Link href={`/invoices/${i._id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm transition-colors hover:bg-muted lg:px-5">
                    <span className="min-w-0 flex-1 sm:flex sm:gap-6"><span className="block font-medium sm:w-44">{i.number}</span><span className="block truncate text-muted-foreground">{i.guestName}{i.roomNumber && `, room ${i.roomNumber}`}</span></span>
                    {(i.kind === "credit_note" || i.status === "cancelled") && <StatusBadge status={i.status} tone={i.kind === "credit_note" ? "info" : "danger"}>{i.kind === "credit_note" ? "Credit note" : "Cancelled"}</StatusBadge>}
                    <span className="hidden text-muted-foreground sm:block">{date(i.date)}</span>
                    <span className="w-24 text-right font-semibold tabular-nums">{money(i.totalPaise)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function MoneyLink({ href, label, value, hint }: { href: string; label: string; value: number; hint: string }) {
  return (
    <Link href={href} className="press flex items-center justify-between gap-3 rounded-xl border bg-card p-4 hover:bg-muted">
      <span className="min-w-0"><span className="block text-sm text-muted-foreground">{label}</span><span className="mt-1 block text-xl font-semibold">{money(value)}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
