"use client";

import { useState, useTransition } from "react";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { returnSale } from "@/actions/pharmacy";
import { FormField, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { Sale } from "@/lib/types";
import { Expiry } from "./bits";
import { newKey } from "./keys";
import { readCount } from "./stock-math";

function ReturnForm({ sale, today, close }: { sale: Sale; today: string; close: () => void }) {
  const [key] = useState(newKey);
  const [units, setUnits] = useState<Record<string, string>>({});
  const [noRestock, setNoRestock] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const lines = sale.lines.filter((l) => l.units > l.returnedUnits);
  const chosen = lines.filter((l) => units[l._id]?.trim());
  const refund = chosen.reduce((sum, l) => sum + Math.round((l.totalPaise * (readCount(units[l._id]) ?? 0)) / l.units), 0);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const bad = chosen.find((l) => !readCount(units[l._id]) || readCount(units[l._id])! > l.units - l.returnedUnits);
    if (!chosen.length) return setError("Enter the units coming back");
    if (bad) return setError(`${bad.medicine.name}: up to ${bad.units - bad.returnedUnits} can come back`);
    setError("");
    start(async () => {
      const result = await returnSale(sale._id, { requestKey: key, reason: reason.trim(), lines: chosen.map((l) => ({ line: l._id, units: Number(units[l._id]), restock: l.expiry >= today && !noRestock[l._id] })) }).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "No answer from the server. Save again, it will be counted once.");
      toast.success("Return saved");
      close();
    });
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-5">
        <ul className="divide-y rounded-lg border">
          {lines.map((l) => {
            const expired = l.expiry < today;
            const most = l.units - l.returnedUnits;
            return (
              <li key={l._id} className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3 p-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">{l.medicine.name}</p>
                  <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">Batch {l.batchNo}<Expiry day={l.expiry} today={today} alertDays={0} /></p>
                  <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm lg:min-h-8">
                    <Checkbox checked={!expired && !noRestock[l._id]} disabled={expired} onCheckedChange={(on) => setNoRestock({ ...noRestock, [l._id]: !on })} />
                    {expired ? "Expired, cannot go back in stock" : "Sealed and fit to sell again"}
                  </label>
                </div>
                <div>
                  <label htmlFor={`return-${l._id}`} className="mb-1 block text-right text-xs text-muted-foreground">of {most}</label>
                  <Input id={`return-${l._id}`} inputMode="numeric" autoComplete="off" value={units[l._id] ?? ""} onChange={(e) => setUnits({ ...units, [l._id]: e.target.value })} className="text-right tabular-nums" />
                </div>
              </li>
            );
          })}
        </ul>
        <FormField label="Reason" name="return-reason"><Input id="return-reason" value={reason} minLength={3} maxLength={200} required onChange={(e) => setReason(e.target.value)} className="h-9" /></FormField>
        <p className="text-sm text-muted-foreground">{sale.bill ? "The bill is credited. Money is given back from the bill, by someone allowed to refund." : "The amount comes off the inpatient running bill."}</p>
      </div>
      <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="mb-3 text-sm font-medium text-warning">{error}</p>}
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm">About <span className="font-semibold tabular-nums">{money(refund)}</span></span>
          <Button type="submit" size="lg" disabled={pending} className="min-w-32">{pending ? "Saving" : "Save return"}</Button>
        </div>
      </div>
    </form>
  );
}

export function SaleReturn({ sale, today }: { sale: Sale; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog trigger={<Button variant="outline"><Undo2 />Return</Button>} title={`Return from ${sale.saleNo}`} description="Enter only the units that came back." open={open} onOpenChange={setOpen}>
      <ReturnForm sale={sale} today={today} close={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}
