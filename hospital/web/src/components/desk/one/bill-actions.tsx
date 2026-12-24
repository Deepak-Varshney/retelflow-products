"use client";

import { useState } from "react";
import { cancelBill, creditBill } from "@/actions/billing";
import { FormDialog } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { Bill } from "@/lib/types";
import { ReasonField } from "./controls";
import { settled, useKeyed } from "./keyed";
import { field } from "./text";

/** Gives up part of a bill. Money already received is then given back with a refund. */
export function CreditBill({ bill, trigger }: { bill: Bill; trigger: React.ReactElement }) {
  const send = useKeyed();
  const left = bill.lines.filter((l) => l.qty > l.creditedQty);
  const [qty, setQty] = useState<Record<string, number>>({});
  const total = left.reduce((sum, l) => sum + Math.round((l.totalPaise * Math.min(qty[l._id] ?? 0, l.qty - l.creditedQty)) / l.qty), 0);
  return (
    <FormDialog
      trigger={trigger}
      wide
      title={`Credit part of ${bill.billNo}`}
      description="Enter how many of each line to take off the bill."
      submitLabel="Make credit note"
      successMessage="Credit note made"
      action={async (form) => {
        const lines = left.map((l) => ({ line: l._id, qty: Number(field(form, `qty-${l._id}`)) || 0 })).filter((l) => l.qty > 0);
        if (!lines.length) return { success: false, message: "Enter a quantity on at least one line." };
        const result = await send((key) => creditBill(bill._id, lines, field(form, "reason"), key));
        if (result.success) setQty({});
        return result;
      }}
    >
      <ul className="divide-y rounded-lg border">
        {left.map((l) => (
          <li key={l._id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <label htmlFor={`qty-${l._id}`} className="min-w-0 flex-1">{l.name}<span className="block text-xs text-muted-foreground">{l.qty - l.creditedQty} on the bill, {money(Math.round(l.totalPaise / l.qty))} each</span></label>
            <Input id={`qty-${l._id}`} name={`qty-${l._id}`} type="number" inputMode="numeric" min={0} max={l.qty - l.creditedQty} step={1} placeholder="0" onChange={(e) => setQty((all) => ({ ...all, [l._id]: Number(e.target.value) || 0 }))} className="h-9 w-20 text-right tabular-nums" />
          </li>
        ))}
      </ul>
      <p className="flex justify-between text-sm font-medium tabular-nums"><span>About to credit</span><span>{money(total)}</span></p>
      <ReasonField />
    </FormDialog>
  );
}

export function CancelBill({ bill, trigger }: { bill: Bill; trigger: React.ReactElement }) {
  return (
    <FormDialog
      trigger={trigger}
      title={`Cancel ${bill.billNo}?`}
      description={bill.kind === "ipd" ? "The charges open again on the running bill and the deposit goes back to the stay." : "The whole bill is credited and its charges are cancelled. This cannot be undone."}
      submitLabel="Cancel this bill"
      successMessage="Bill cancelled"
      action={(form) => settled(cancelBill(bill._id, field(form, "reason")))}
    >
      {bill.paidPaise - bill.depositAppliedPaise > bill.refundedPaise && <p className="text-sm">{money(bill.paidPaise - bill.depositAppliedPaise - bill.refundedPaise)} was received. Record a refund after cancelling.</p>}
      <ReasonField />
    </FormDialog>
  );
}
