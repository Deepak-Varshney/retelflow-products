import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, CreditCard, Landmark, ReceiptText, Smartphone, type LucideIcon } from "lucide-react";
import { load } from "@/components/desk/one/load";
import { modeName } from "@/components/desk/one/payment-list";
import { patientMeta } from "@/components/desk/one/text";
import { EmptyState, LiveRefresh, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, dateTime, label, money, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { BillingHome, PaymentMode } from "@/lib/types";

export const metadata: Metadata = { title: "Billing" };

const ICON: Record<PaymentMode, LucideIcon> = { cash: Banknote, upi: Smartphone, card: CreditCard, bank: Landmark };
const item = "flex min-h-14 items-center gap-3 px-4 py-2 text-sm hover:bg-muted lg:min-h-12 lg:px-5";
const more = "inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline lg:min-h-0";

export default async function BillingPage() {
  const me = await requireAccess("bills");
  const home = await load<BillingHome>("/home/billing");
  const { collections } = home;
  const create = can(me, "bills", "create");
  return (
    <>
      <LiveRefresh seconds={20} />
      <PageHeader title="Billing" description={weekdayDate(todayIST())}>
        {create && <Button size="lg" nativeButton={false} render={<Link href="/billing/new" />}><ReceiptText />New bill</Button>}
      </PageHeader>

      <section aria-label="Collected today" className="mb-4 rounded-xl border bg-card p-4 lg:flex lg:items-center lg:gap-8 lg:p-5">
        <div>
          <p className="text-sm text-muted-foreground">Collected today</p>
          <p className="font-display text-3xl font-semibold tabular-nums">{money(collections.netPaise)}</p>
          <p className="text-xs text-muted-foreground tabular-nums">{money(collections.depositsPaise)} in deposits, {money(collections.refundedPaise)} given back</p>
        </div>
        <dl className="mt-4 grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:mt-0 lg:border-l lg:pl-8">
          {collections.byMode.map((m) => {
            const Icon = ICON[m.mode];
            return (
              <div key={m.mode}>
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{modeName(m.mode)}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{money(m.netPaise)}</dd>
              </div>
            );
          })}
        </dl>
      </section>

      {home.pendingPayments.length > 0 && (
        <Panel title="Payments that need a check" flush className="mb-4 border-warning/50">
          <p className="px-4 pb-2 text-sm text-muted-foreground lg:px-5">The connection dropped while these were being saved. Open each one and look at the balance before you collect again.</p>
          <ul className="divide-y">
            {home.pendingPayments.map((p) => (
              <li key={p._id}>
                <Link href={p.bill ? `/bills/${p.bill._id}` : p.admission ? `/admissions/${p.admission._id}` : "/payments?status=pending"} className={item}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.patientName}</span><span className="block text-xs text-muted-foreground">{[label(p.kind), modeName(p.mode), p.bill?.billNo ?? p.admission?.ipdNo, dateTime(p.at)].filter(Boolean).join(", ")}</span></span>
                  <span className="tabular-nums">{money(p.amountPaise)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`Waiting to pay${home.openPatients.length ? `, ${home.openPatients.length}` : ""}`} flush>
          {!home.openPatients.length && <EmptyState icon={ReceiptText} title="No open charges" text="Patients appear here as soon as they get a token, a test or a service." />}
          <ul className="divide-y">
            {home.openPatients.map((o) => (
              <li key={o.patient._id}>
                <Link href={create ? `/billing/new?patient=${o.patient._id}` : `/patients/${o.patient._id}`} className={item}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{o.patient.name}</span><span className="block truncate text-xs text-muted-foreground">{patientMeta(o.patient)}, {o.chargeCount === 1 ? "1 charge" : `${o.chargeCount} charges`}</span></span>
                  <span className="font-semibold tabular-nums">{money(o.totalPaise)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="grid min-w-0 gap-4">
          <Panel title="Ready for the final bill" flush>
            {!home.readyToBill.length && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">No signed discharge is waiting for a bill.</p>}
            <ul className="divide-y">
              {home.readyToBill.map((a) => (
                <li key={a._id}>
                  <Link href={`/admissions/${a._id}`} className={item}>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.patient.name}</span><span className="block truncate text-xs text-muted-foreground">{a.ipdNo}, {a.ward.name}, {a.bed.label}</span></span>
                    <span className="text-xs text-muted-foreground">{a.dayCount === 1 ? "1 day" : `${a.dayCount} days`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Unpaid bills" flush action={<Link href="/bills?state=unpaid" className={more}>See all</Link>}>
            {!home.dueBills.length && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">Every bill is settled.</p>}
            <ul className="divide-y">
              {home.dueBills.map((b) => (
                <li key={b._id}>
                  <Link href={`/bills/${b._id}`} className={item}>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{b.customerName}</span><span className="block text-xs text-muted-foreground">{b.billNo}, {date(b.date)}</span></span>
                    <span className="text-right"><span className="block font-semibold tabular-nums">{money(b.balancePaise)}</span>{b.payState === "part_paid" && <span className="block text-xs text-muted-foreground">of {money(b.totalPaise)}</span>}</span>
                    {b.payState !== "unpaid" && <StatusBadge status={b.payState} className="hidden sm:inline-flex" />}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
