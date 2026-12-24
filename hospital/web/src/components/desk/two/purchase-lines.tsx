"use client";

import { useState } from "react";
import { loadPurchase } from "@/actions/pharmacy";
import { ResponsiveDialog } from "@/components/kit";
import { date, money } from "@/lib/format";
import type { Purchase } from "@/lib/types";
import { expiryText } from "./stock-math";

/** Opens the lines of a purchase without leaving the list. */
export function PurchaseLines({ purchase }: { purchase: Purchase }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState(purchase.lines);
  const [failed, setFailed] = useState(false);
  const change = (next: boolean) => {
    setOpen(next);
    if (next && !lines?.length) void loadPurchase(purchase._id).then((r) => (r.success && r.data ? setLines(r.data.lines) : setFailed(true)), () => setFailed(true));
  };
  return (
    <ResponsiveDialog wide open={open} onOpenChange={change} trigger={<button type="button" className="inline-flex min-h-11 cursor-pointer items-center font-medium hover:underline md:min-h-0">{purchase.purchaseNo}</button>} title={`${purchase.supplier.name}, ${purchase.invoiceNo}`} description={`${purchase.purchaseNo}, invoice of ${date(purchase.invoiceOn)}, entered by ${purchase.by.name}`}>
      <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        {!lines?.length && <p className="py-6 text-sm text-muted-foreground">{failed ? "Could not load the lines. Close this and try again." : "Loading the lines"}</p>}
        <ul className="divide-y">
          {(lines ?? []).map((l, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2.5 text-sm">
              <span className="font-medium">{l.medicine.name}</span>
              <span className="text-right font-medium tabular-nums">{money(l.totalPaise)}</span>
              <span className="text-xs text-muted-foreground">Batch <span className="text-foreground">{l.batchNo}</span>, expiry {expiryText(l.expiry)}</span>
              <span className="text-right text-xs text-muted-foreground tabular-nums">{l.packs}{l.freePacks ? ` + ${l.freePacks} free` : ""} x {l.unitsPerPack}, cost {money(l.packCostPaise)}, MRP {money(l.packMrpPaise)}, GST {l.taxRate}%</span>
            </li>
          ))}
        </ul>
        {lines?.length > 0 && (
          <dl className="mt-2 grid justify-end gap-1 border-t pt-3 text-sm tabular-nums">
            <div className="flex justify-between gap-8"><dt className="text-muted-foreground">Before GST</dt><dd>{money(purchase.taxablePaise)}</dd></div>
            <div className="flex justify-between gap-8"><dt className="text-muted-foreground">GST</dt><dd>{money(purchase.taxPaise)}</dd></div>
            <div className="flex justify-between gap-8 font-semibold"><dt>Total</dt><dd>{money(purchase.totalPaise)}</dd></div>
          </dl>
        )}
      </div>
    </ResponsiveDialog>
  );
}
