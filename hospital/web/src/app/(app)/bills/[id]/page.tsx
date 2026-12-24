import type { Metadata } from "next";
import Link from "next/link";
import { load } from "@/components/desk/one/load";
import { CancelBill, CreditBill } from "@/components/desk/one/bill-actions";
import { Notice, PrintPageButton } from "@/components/desk/one/controls";
import { CollectMoney, RefundMoney } from "@/components/desk/one/money-fields";
import { PaymentList } from "@/components/desk/one/payment-list";
import { PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Bill } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Bill" };

function Sum({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={cn("flex items-baseline justify-between gap-4", strong ? "border-t pt-2 font-semibold" : "text-muted-foreground")}><dt>{label}</dt><dd className={cn("tabular-nums", strong ? "font-display text-xl" : "text-foreground")}>{value}</dd></div>;
}

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("bills");
  const { id } = await params;
  const bill = await load<Bill>(`/bills/${id}`);
  const live = bill.status === "issued";
  const update = can(me, "bills", "update");
  const counter = bill.kind === "opd" || bill.kind === "lab";
  const giveBack = Math.max(0, -bill.balancePaise);
  const due = live ? Math.max(0, bill.balancePaise) : 0;
  const name = bill.patient?.name ?? bill.customerName;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2.5">{bill.billNo}<StatusBadge status={live ? bill.payState : "cancelled"} /></span>}
        description={<>{bill.patient ? <Link href={`/patients/${bill.patient._id}`} className="font-medium text-brand hover:underline">{name}</Link> : name}{bill.patient && `, ${bill.patient.uhid}`}. {date(bill.date)}, by {bill.by.name}.{bill.admission && <> <Link href={`/admissions/${bill.admission._id}`} className="font-medium text-brand hover:underline">{bill.admission.ipdNo}</Link></>}</>}
      >
        {due > 0 && can(me, "payments", "create") && <CollectMoney target={{ bill: bill._id }} duePaise={due} title={`Collect on ${bill.billNo}`} trigger={<Button size="lg">Collect {money(due)}</Button>} />}
        {giveBack > 0 && can(me, "refunds", "create") && <RefundMoney target={{ bill: bill._id }} maxPaise={giveBack} title={`Refund on ${bill.billNo}`} trigger={<Button size="lg">Refund {money(giveBack)}</Button>} />}
        <PrintPageButton path={`/print/bill/${bill._id}`} label="Print A4" />
        <PrintPageButton path={`/print/bill/${bill._id}?size=80`} label="Print 80mm" />
      </PageHeader>
      {!live && <Notice className="mb-4">This bill is cancelled. {bill.cancelReason}</Notice>}
      {giveBack > 0 && !can(me, "refunds", "create") && <Notice className="mb-4">{money(giveBack)} is to be given back. A billing or admin login can record the refund.</Notice>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="Lines" flush>
          <ul className="divide-y">
            {bill.lines.map((l) => (
              <li key={l._id} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm lg:px-5">
                <div className="min-w-0">
                  <p>{l.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[`${l.qty} x ${money(l.unitPaise)}`, l.discountPaise > 0 && `${money(l.discountPaise)} off`, l.taxPaise > 0 && `${l.taxRate}% GST ${money(l.taxPaise)}`, l.batchNo && `batch ${l.batchNo}`].filter(Boolean).join(", ")}
                  </p>
                  {l.creditedQty > 0 && <p className="text-xs text-warning">{l.creditedQty === l.qty ? "Credited" : `${l.creditedQty} credited`}</p>}
                </div>
                <span className="shrink-0 tabular-nums">{money(l.totalPaise)}</span>
              </li>
            ))}
          </ul>
          <dl className="ml-auto grid max-w-sm gap-1.5 border-t px-4 py-4 text-sm lg:px-5">
            <Sum label="Before discount and tax" value={money(bill.subtotalPaise)} />
            {bill.discountPaise > 0 && <Sum label={bill.discountReason ? `Discount (${bill.discountReason})` : "Discount"} value={`- ${money(bill.discountPaise)}`} />}
            {bill.cgstPaise + bill.sgstPaise > 0 && <><Sum label="CGST" value={money(bill.cgstPaise)} /><Sum label="SGST" value={money(bill.sgstPaise)} /></>}
            {bill.roundOffPaise !== 0 && <Sum label="Round off" value={money(bill.roundOffPaise)} />}
            <Sum strong label="Total" value={money(bill.totalPaise)} />
            {bill.creditedPaise > 0 && <Sum label="Credited" value={`- ${money(bill.creditedPaise)}`} />}
            {bill.depositAppliedPaise > 0 && <Sum label="Deposit used" value={money(bill.depositAppliedPaise)} />}
            <Sum label="Received" value={money(bill.paidPaise - bill.depositAppliedPaise)} />
            {bill.refundedPaise > 0 && <Sum label="Given back" value={money(bill.refundedPaise)} />}
            <Sum strong label={bill.balancePaise < 0 ? "To give back" : "Balance"} value={money(Math.abs(bill.balancePaise))} />
          </dl>
        </Panel>
        <div className="grid min-w-0 gap-4">
          <Panel title="Payments" flush><PaymentList payments={bill.payments} empty="No payment yet." /></Panel>
          {bill.credits.length > 0 && (
            <Panel title="Credit notes" flush>
              <ul className="divide-y">
                {bill.credits.map((c) => (
                  <li key={c._id} className="px-4 py-2.5 text-sm lg:px-5">
                    <div className="flex justify-between gap-3"><span className="font-medium">{c.creditNo}</span><span className="tabular-nums">{money(c.amountPaise)}</span></div>
                    <p className="text-xs text-muted-foreground">{c.reason}. {c.by.name}, {dateTime(c.at)}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {live && update && (
            <Panel title="Correct this bill">
              {bill.kind === "pharmacy" ? (
                <p className="text-sm text-muted-foreground">Pharmacy bills are corrected with a sale return at the pharmacy, so the stock stays right.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {counter && bill.lines.some((l) => l.qty > l.creditedQty) && <CreditBill bill={bill} trigger={<Button variant="outline" size="lg">Credit some lines</Button>} />}
                  <CancelBill bill={bill} trigger={<Button variant="destructive" size="lg">Cancel bill</Button>} />
                  {bill.kind === "ipd" && <p className="w-full text-xs text-muted-foreground">An inpatient bill can be cancelled until the patient has left.</p>}
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
