"use client";

import Link from "next/link";
import { Check, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/kit";
import { money } from "@/lib/format";
import { Expiry } from "./bits";
import type { FinishedSale } from "./sale-types";

/** What was really saved, batch by batch, so the strips in hand can be checked against it. */
export function SaleDone({ done, today, onNew }: { done: FinishedSale; today: string; onNew: () => void }) {
  const { sale, changePaise, expectedPaise, askedPaise } = done;
  const differs = Math.abs(sale.totalPaise - expectedPaise) >= 100;
  const due = sale.bill && sale.payState !== "paid";
  return (
    <section aria-live="polite" className="mx-auto max-w-2xl overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="flex gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-success/12 text-success"><Check className="size-5" /></span>
          <div>
            <h2 className="text-lg font-semibold">{sale.saleNo} is saved</h2>
            <p className="text-sm text-muted-foreground">{sale.customerName || sale.patient?.name || "Walk-in customer"}{sale.admission ? ", added to the inpatient running bill" : ""}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl font-semibold">{money(sale.totalPaise)}</p>
          {sale.payState && <StatusBadge status={sale.payState} tone={sale.payState === "paid" ? "success" : "warning"} />}
        </div>
      </div>
      {changePaise > 0 && sale.payState === "paid" && <p className="border-t bg-accent px-5 py-3 text-accent-foreground">Give back <span className="font-display text-lg font-semibold">{money(changePaise)}</span> in change</p>}
      {differs && <p className="border-t px-5 py-3 text-sm font-medium text-warning">The saved total differs from what was on screen. Check the list below before handing over.</p>}
      {due && askedPaise > 0 && <p className="border-t px-5 py-3 text-sm font-medium text-warning">{sale.payState === "part_paid" ? "Part of the bill is still due." : "The sale is saved but the payment was not recorded. Do not sell it again: collect it on the bill."}</p>}
      <ul className="divide-y border-t">
        {sale.lines.map((l) => (
          <li key={l._id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-5 py-2.5 text-sm">
            <span className="font-medium">{l.medicine.name}</span>
            <span className="tabular-nums">x {l.units}</span>
            <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">Batch <span className="font-medium text-foreground">{l.batchNo}</span><Expiry day={l.expiry} today={today} alertDays={60} /></span>
            <span className="text-right text-xs text-muted-foreground tabular-nums">{money(l.totalPaise)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t p-5">
        <Button size="lg" autoFocus onClick={onNew} onKeyDown={(e) => e.repeat && e.preventDefault()} className="flex-1 sm:min-w-32 sm:flex-none">New sale</Button>
        {sale.bill && <Button size="lg" variant="outline" nativeButton={false} render={<Link href={`/print/bill/${sale.bill}`} target="_blank" />}><Printer />Print bill</Button>}
        {due && <Button size="lg" variant="outline" nativeButton={false} render={<Link href={`/bills/${sale.bill}`} />}>Collect on the bill</Button>}
        <Button size="lg" variant="ghost" nativeButton={false} render={<Link href={`/pharmacy/sales/${sale._id}`} />}>Open sale</Button>
      </div>
    </section>
  );
}
