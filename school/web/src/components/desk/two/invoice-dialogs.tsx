"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { cancelInvoice, createInvoice, waiveLateFee } from "@/actions/desk-fees";
import { findStudents } from "@/actions/desk-lookup";
import { FormDialog, FormField, Picker, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { date, money } from "@/lib/format";
import type { FeeHead, Invoice } from "@/lib/types";
import { newKey } from "./key";
import { ReasonDialog } from "./reason-dialog";
import { Status, StudentLine } from "./shared";

export type InvoiceRights = { cancel: boolean; waive: boolean; collect: boolean };

function Line({ label, paise, strong }: { label: string; paise: number; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "border-t font-semibold" : ""}`}><dt className={strong ? "" : "text-muted-foreground"}>{label}</dt><dd className="tabular-nums">{money(paise)}</dd></div>;
}

/** The invoice number opens its lines and the actions allowed on it. */
export function InvoiceDialog({ invoice: i, rights }: { invoice: Invoice; rights: InvoiceRights }) {
  const [open, setOpen] = useState(false);
  const untouched = i.status !== "cancelled" && i.paidPaise === 0 && i.lateFeePaidPaise === 0;
  return (
    <ResponsiveDialog trigger={<button type="button" className="min-h-11 cursor-pointer text-left font-medium text-primary hover:underline lg:min-h-0">{i.number}</button>} title={i.title} description={`${i.number}, due ${date(i.dueDate)}`} open={open} onOpenChange={setOpen}>
      <div className="overflow-y-auto px-5 pb-5">
        <div className="flex items-start justify-between gap-3"><StudentLine student={i.student} /><Status value={i.status} /></div>
        <dl className="mt-4">
          {i.lines.map((l, n) => <Line key={n} label={l.name} paise={l.amountPaise} />)}
          {i.concessionPaise > 0 && <Line label="Concession" paise={-i.concessionPaise} />}
          <Line label="Invoice total" paise={i.netPaise} strong />
          {i.paidPaise > 0 && <Line label="Paid" paise={-i.paidPaise} />}
          {i.lateFeeDuePaise > 0 && <Line label="Late fee due" paise={i.lateFeeDuePaise} />}
          {i.lateFeePaidPaise > 0 && <Line label="Late fee paid (separate from the total)" paise={i.lateFeePaidPaise} />}
          {i.lateFeeWaivedPaise > 0 && <Line label="Late fee waived" paise={i.lateFeeWaivedPaise} />}
          <Line label="Balance" paise={i.balancePaise} strong />
        </dl>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {rights.cancel && untouched && <ReasonDialog trigger={<Button variant="ghost" size="lg" className="text-destructive">Cancel invoice</Button>} title={`Cancel ${i.number}?`} description="The family will no longer owe this. You can bill the installment again later." action={cancelInvoice.bind(null, i._id)} submitLabel="Cancel invoice" successMessage="Invoice cancelled" />}
          {rights.waive && i.lateFeeDuePaise > 0 && (
            <ReasonDialog trigger={<Button variant="outline" size="lg">Waive late fee</Button>} title="Waive late fee" description={`Up to ${money(i.lateFeeDuePaise)} can be waived today.`} action={waiveLateFee.bind(null, i._id)} submitLabel="Waive" successMessage="Late fee waived">
              <FormField label="Amount in rupees" name="amount"><Input id="amount" name="amount" inputMode="decimal" defaultValue={i.lateFeeDuePaise / 100} required className="h-9" /></FormField>
            </ReasonDialog>
          )}
          {rights.collect && i.balancePaise > 0 && <Button size="lg" nativeButton={false} render={<Link href={`/fees/collect?student=${i.student._id}`} />}>Collect</Button>}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

function BillLines({ heads }: { heads: FeeHead[] }) {
  const [key] = useState(newKey);
  const [rows, setRows] = useState([{ id: "first", head: "", amount: "" }]);
  const change = (id: string, part: Partial<(typeof rows)[number]>) => setRows((now) => now.map((r) => (r.id === id ? { ...r, ...part } : r)));
  return (
    <div className="grid gap-2">
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ head, amount }) => ({ head, amount })))} />
      <p className="text-sm font-medium">Charges</p>
      {rows.map((r, i) => (
        <div key={r.id} className="flex gap-2">
          <NativeSelect aria-label={`Fee head ${i + 1}`} value={r.head} onChange={(e) => change(r.id, { head: e.target.value })} className="min-w-0 flex-1 [&>select]:h-9">
            <NativeSelectOption value="">Fee head</NativeSelectOption>
            {heads.map((h) => <NativeSelectOption key={h._id} value={h._id}>{h.name}</NativeSelectOption>)}
          </NativeSelect>
          <Input aria-label={`Amount ${i + 1} in rupees`} placeholder="₹" inputMode="decimal" value={r.amount} onChange={(e) => change(r.id, { amount: e.target.value })} className="h-9 w-28 text-right tabular-nums" />
          <Button type="button" variant="ghost" size="icon-lg" aria-label="Remove charge" disabled={rows.length === 1} onClick={() => setRows((now) => now.filter((x) => x.id !== r.id))}><X /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => setRows((now) => [...now, { id: newKey(), head: "", amount: "" }])}><Plus />Add charge</Button>
      {!heads.length && <p className="text-sm text-muted-foreground">No fee heads yet. Add them under Fee structures first.</p>}
    </div>
  );
}

/** A one-off bill, such as a lost ID card or a field trip. */
export function BillDialog({ heads, today }: { heads: FeeHead[]; today: string }) {
  return (
    <FormDialog trigger={<Button><Plus />One-off bill</Button>} title="One-off bill" description="For one student, outside the fee structure." action={createInvoice} submitLabel="Create bill" successMessage="Bill created">
      <FormField label="Student" name="student"><Picker name="student" search={findStudents} placeholder="Name or admission number" required /></FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Title" name="title"><Input id="title" name="title" placeholder="Science trip" required maxLength={100} className="h-9" /></FormField>
        <FormField label="Due date" name="dueDate"><Input id="dueDate" name="dueDate" type="date" defaultValue={today} required className="h-9" /></FormField>
      </div>
      <BillLines heads={heads} />
    </FormDialog>
  );
}
