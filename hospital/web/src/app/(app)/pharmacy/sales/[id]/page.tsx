import type { Metadata } from "next";
import Link from "next/link";
import { Printer } from "lucide-react";
import { Wristband } from "@/components/clinical/wristband";
import { Detail, LiveRefresh, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Expiry, ScheduleBadge } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { SaleReturn } from "@/components/desk/two/sale-return";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { dateTime, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Sale } from "@/lib/types";

export const metadata: Metadata = { title: "Sale" };

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("sales"), params]);
  const sale = await load<Sale>(`/sales/${id}`);
  const today = todayIST();
  const left = sale.lines.some((l) => l.units > l.returnedUnits);
  const seeBill = sale.bill && can(me, "bills");
  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title={sale.saleNo} description={`${dateTime(sale.at)}, sold by ${sale.by.name}`}>
        {seeBill && <Button variant="outline" nativeButton={false} render={<Link href={`/bills/${sale.bill}`} />}>Open bill</Button>}
        {seeBill && <Button variant="outline" nativeButton={false} render={<Link href={`/print/bill/${sale.bill}`} target="_blank" />}><Printer />Print</Button>}
        {can(me, "sales", "update") && left && <SaleReturn sale={sale} today={today} />}
      </PageHeader>
      <div className="grid gap-4">
        {sale.patient && <Wristband patient={sale.patient} />}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Panel title="Medicines" flush>
            <ul className="divide-y">
              {sale.lines.map((l) => (
                <li key={l._id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-4 py-3 text-sm lg:px-5">
                  <span className="flex flex-wrap items-center gap-2 font-medium">{l.medicine.name}<ScheduleBadge schedule={l.schedule} /></span>
                  <span className="text-right font-medium tabular-nums">{money(l.totalPaise)}</span>
                  <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">Batch <span className="font-medium text-foreground">{l.batchNo}</span><Expiry day={l.expiry} today={today} alertDays={0} /></span>
                  <span className="text-right text-xs text-muted-foreground tabular-nums">{l.units} at {money(l.packMrpPaise)} / {l.unitsPerPack}{l.discountPaise > 0 && `, less ${money(l.discountPaise)}`}{l.taxRate > 0 && `, GST ${l.taxRate}%`}</span>
                  {l.returnedUnits > 0 && <span className="text-xs font-medium text-warning">{l.returnedUnits} returned</span>}
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between border-t px-4 py-3 lg:px-5"><span className="text-sm text-muted-foreground">Total</span><span className="font-display text-xl font-semibold">{money(sale.totalPaise)}</span></div>
          </Panel>
          <Panel title="Details">
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-1">
              <Detail label="Customer">{sale.customerName || sale.patient?.name || "Walk-in customer"}</Detail>
              <Detail label="Phone">{sale.customerPhone}</Detail>
              <Detail label="Prescriber">{sale.prescriberName}</Detail>
              <Detail label="Payment">
                {sale.payState ? <StatusBadge status={sale.payState} tone={sale.payState === "paid" ? "success" : "warning"} /> : sale.admission && can(me, "admissions") ? <Link href={`/admissions/${sale.admission}`} className="text-brand hover:underline">On the inpatient running bill</Link> : "On the inpatient running bill"}
              </Detail>
            </dl>
          </Panel>
        </div>
      </div>
    </>
  );
}
