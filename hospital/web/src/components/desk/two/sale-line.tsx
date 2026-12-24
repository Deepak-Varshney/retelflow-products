"use client";

import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Expiry, ScheduleBadge } from "./bits";
import type { LineCheck, SaleLineDraft } from "./sale-types";
import { expiryText, unitText, usableBatches } from "./stock-math";

const GRID = "md:grid-cols-[minmax(0,1fr)_14rem_5.5rem_5.5rem_6rem_2.25rem]";

export function SaleLineHead() {
  return (
    <div className={cn("hidden gap-x-3 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground md:grid", GRID)}>
      <span>Medicine</span><span>Batch and expiry</span><span>Units</span><span>Discount ₹</span><span className="text-right">Amount</span><span />
    </div>
  );
}

/** One markup for both sizes, so a line has a single quantity box wherever it is shown. */
export function SaleLineRow({ line, check, today, onChange, onRemove }: { line: SaleLineDraft; check: LineCheck; today: string; onChange: (change: Partial<SaleLineDraft>) => void; onRemove: () => void }) {
  const { medicine: m, batches } = line;
  const usable = batches ? usableBatches(batches, today) : [];
  const showing = check.parts.length ? check.parts : usable.slice(0, 1).map((batch) => ({ batch, units: 0 }));
  const id = `line-${line.key}`;
  return (
    <li className={cn("grid grid-cols-[1fr_1fr_auto] items-start gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0 md:gap-y-1", GRID, !check.included && "bg-muted/30")}>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">{m.name} {m.strength}<ScheduleBadge schedule={m.schedule} /></p>
        <p className="mt-0.5 text-xs text-muted-foreground">{[m.generic, m.rack && `Rack ${m.rack}`].filter(Boolean).join(", ")}</p>
        {line.note && <p className="mt-1 text-xs">{line.note}</p>}
      </div>

      <div className="order-3 col-span-3 min-w-0 md:order-none md:col-span-1">
        {batches === undefined && <p className="text-sm text-muted-foreground">Loading batches</p>}
        {batches === null && <p className="text-sm text-muted-foreground">Batch is shown after the sale</p>}
        {batches && !usable.length && <p className="text-sm font-medium text-warning">No unexpired stock</p>}
        {usable.length > 1 && (
          <NativeSelect aria-label={`Batch of ${m.name}`} value={line.batch} onChange={(e) => onChange({ batch: e.target.value })} className="mb-1 w-full">
            <NativeSelectOption value="">First to expire</NativeSelectOption>
            {usable.map((b) => <NativeSelectOption key={b._id} value={b._id}>{b.batchNo}, {expiryText(b.expiry)}, {b.qtyUnits} left</NativeSelectOption>)}
          </NativeSelect>
        )}
        <ul className="grid gap-0.5 text-xs">
          {showing.map(({ batch, units }) => (
            <li key={batch._id} className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium">{batch.batchNo}</span>
              <Expiry day={batch.expiry} today={today} alertDays={60} />
              {units > 0 && showing.length > 1 && <span className="tabular-nums">x {units}</span>}
              <span className="text-muted-foreground tabular-nums">MRP {money(batch.packMrpPaise)} / {batch.unitsPerPack}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="order-4 md:order-none">
        <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground md:sr-only">Units</label>
        <Input id={id} data-step data-units={line.key} inputMode="numeric" autoComplete="off" enterKeyHint="next" value={line.units} aria-invalid={Boolean(check.problem) && batches !== undefined} aria-describedby={`${id}-state`} onChange={(e) => onChange({ units: e.target.value })} className="text-right tabular-nums" />
      </div>
      <div className="order-5 md:order-none">
        <label htmlFor={`${id}-discount`} className="mb-1 block text-xs text-muted-foreground md:sr-only">Discount ₹</label>
        <Input id={`${id}-discount`} inputMode="decimal" autoComplete="off" value={line.discount} onChange={(e) => onChange({ discount: e.target.value })} className="text-right tabular-nums" />
      </div>
      <p className="order-6 self-end pb-2.5 text-right text-sm font-medium tabular-nums md:order-none md:self-auto md:pt-1.5 md:pb-0">{check.included && batches ? money(check.totalPaise) : "-"}</p>
      <button type="button" onClick={onRemove} aria-label={`Remove ${m.name}`} className="press order-2 -mt-2 -mr-2 grid size-11 cursor-pointer place-items-center justify-self-end rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:order-none md:mt-0 md:size-8"><X className="size-4" /></button>
      <p id={`${id}-state`} className={cn("order-7 col-span-3 text-xs md:order-none md:col-span-6", check.problem && batches !== undefined ? "font-medium text-warning" : "text-muted-foreground")}>
        {check.problem || (check.included ? "" : `Left out until you enter units. ${unitText(m.stockUnits, m.unit)} in stock, ${m.unitsPerPack} in a pack.`)}
      </p>
    </li>
  );
}
