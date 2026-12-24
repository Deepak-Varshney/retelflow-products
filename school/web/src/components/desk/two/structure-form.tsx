"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { saveStructure } from "@/actions/desk-fees";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, money, toPaise } from "@/lib/format";
import type { AcademicYear, FeeHead, FeeStructure } from "@/lib/types";
import { newKey } from "./key";
import { Chips, Choice, type Option } from "./shared";

type Draft = { id: string; _id?: string; name: string; dueDate: string; transportMonths: string; amounts: Record<string, string> };

const rupees = (paise: number) => String(paise / 100);
const blank = (name: string, dueDate: string): Draft => ({ id: newKey(), name, dueDate, transportMonths: "0", amounts: {} });
const total = (d: Draft) => Object.values(d.amounts).reduce((sum, v) => sum + (toPaise(v) ?? 0), 0);

/** The same day `months` later, or the last day of a shorter month. */
function monthsLater(day: string, months: number) {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
  const last = Number(new Date(Date.UTC(y, m + months, 0)).toISOString().slice(8, 10));
  return addDays(first, Math.min(d, last) - 1);
}

function SplitYearly({ heads, start, onSplit }: { heads: FeeHead[]; start: string; onSplit: (rows: Draft[]) => void }) {
  const [yearly, setYearly] = useState<Record<string, string>>({});
  const [parts, setParts] = useState("4");
  const [first, setFirst] = useState(start);
  const split = () => {
    const n = Number(parts);
    onSplit(
      Array.from({ length: n }, (_, i) => {
        const amounts: Record<string, string> = {};
        for (const [head, value] of Object.entries(yearly)) {
          const paise = toPaise(value);
          if (!paise) continue;
          // Whole rupees in each part. What is left over goes to the first one.
          const each = Math.floor(paise / n / 100) * 100;
          amounts[head] = rupees(i === 0 ? paise - each * (n - 1) : each);
        }
        const name = n === 1 ? "Yearly fee" : n === 2 ? `Half ${i + 1}` : n === 4 ? `Quarter ${i + 1}` : `Installment ${i + 1}`;
        return { ...blank(name, monthsLater(first, (12 / n) * i)), transportMonths: String(12 / n), amounts };
      }),
    );
  };
  return (
    <details className="rounded-lg border bg-muted/40 px-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary">Split yearly amount</summary>
      <div className="grid gap-3 pb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {heads.map((h) => <FormField key={h._id} label={`${h.name} a year`} name={`y-${h._id}`}><Input id={`y-${h._id}`} inputMode="decimal" placeholder="₹" value={yearly[h._id] ?? ""} onChange={(e) => setYearly({ ...yearly, [h._id]: e.target.value })} className="h-9 tabular-nums" /></FormField>)}
          <FormField label="Paid in" name="parts"><Choice name="parts" value={parts} onChange={(e) => setParts(e.target.value)} options={[{ value: "1", label: "1 payment" }, { value: "2", label: "2 halves" }, { value: "3", label: "3 terms" }, { value: "4", label: "4 quarters" }, { value: "12", label: "12 months" }]} /></FormField>
          <FormField label="First due date" name="first"><Input id="first" type="date" value={first} onChange={(e) => e.target.value && setFirst(e.target.value)} className="h-9" /></FormField>
        </div>
        <Button type="button" variant="outline" className="justify-self-start" disabled={!Object.values(yearly).some((v) => toPaise(v))} onClick={split}>Fill the installments below</Button>
      </div>
    </details>
  );
}

function Installments({ heads, start, structure }: { heads: FeeHead[]; start: string; structure?: FeeStructure }) {
  const [rows, setRows] = useState<Draft[]>(
    () => structure?.installments.map((i) => ({ id: i._id, _id: i._id, name: i.name, dueDate: i.dueDate, transportMonths: String(i.transportMonths), amounts: Object.fromEntries(i.lines.map((l) => [l.head._id, rupees(l.amountPaise)])) })) ?? [blank("Quarter 1", start)],
  );
  const change = (id: string, part: Partial<Draft>) => setRows((now) => now.map((r) => (r.id === id ? { ...r, ...part } : r)));
  return (
    <div className="grid gap-3">
      <input type="hidden" name="installments" value={JSON.stringify(rows)} />
      <SplitYearly heads={heads} start={start} onSplit={setRows} />
      {rows.map((r, n) => (
        <fieldset key={r.id} className="grid gap-3 rounded-lg border p-3 sm:p-4">
          <legend className="sr-only">Installment {n + 1}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_10rem_8rem_auto] sm:items-end">
            <FormField label="Installment" name={`n-${r.id}`} className="col-span-2 sm:col-span-1"><Input id={`n-${r.id}`} value={r.name} onChange={(e) => change(r.id, { name: e.target.value })} required className="h-9" /></FormField>
            <FormField label="Due date" name={`d-${r.id}`}><Input id={`d-${r.id}`} type="date" value={r.dueDate} onChange={(e) => change(r.id, { dueDate: e.target.value })} required className="h-9" /></FormField>
            <FormField label="Bus fee months" name={`t-${r.id}`}><Input id={`t-${r.id}`} type="number" min={0} max={12} value={r.transportMonths} onChange={(e) => change(r.id, { transportMonths: e.target.value })} className="h-9" /></FormField>
            <Button type="button" variant="ghost" size="icon-lg" aria-label={`Remove ${r.name || "installment"}`} disabled={rows.length === 1} onClick={() => setRows((now) => now.filter((x) => x.id !== r.id))}><X /></Button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {heads.map((h) => <FormField key={h._id} label={h.name} name={`${r.id}-${h._id}`}><Input id={`${r.id}-${h._id}`} inputMode="decimal" placeholder="₹0" value={r.amounts[h._id] ?? ""} onChange={(e) => change(r.id, { amounts: { ...r.amounts, [h._id]: e.target.value } })} className="h-9 tabular-nums" /></FormField>)}
          </div>
          <p className="text-right text-sm text-muted-foreground tabular-nums">{money(total(r))}</p>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => setRows((now) => [...now, blank(`Installment ${now.length + 1}`, monthsLater(now.at(-1)?.dueDate || start, 3))])}><Plus />Add installment</Button>
        <p className="text-sm font-semibold tabular-nums">Yearly total {money(rows.reduce((sum, r) => sum + total(r), 0))}</p>
      </div>
    </div>
  );
}

export function StructureForm({ trigger, structure, heads, levels, years, year, levelsLabel }: { trigger: React.ReactElement; structure?: FeeStructure; heads: FeeHead[]; levels: Option[]; years: AcademicYear[]; year: AcademicYear | null; levelsLabel: string }) {
  return (
    <FormDialog wide trigger={trigger} title={structure ? structure.name : "New fee structure"} description="Bus fees are added on their own from each student's stop." action={saveStructure.bind(null, structure?._id ?? null)} submitLabel="Save structure">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={structure?.name} placeholder="Middle school 2026-27" required maxLength={80} className="h-9" /></FormField>
        {!structure && <FormField label="Year" name="year"><Choice name="year" required defaultValue={year?._id} options={years.filter((y) => y.status !== "closed").map((y) => ({ value: y._id, label: y.name }))} /></FormField>}
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">{levelsLabel}</p>
        <Chips name="levels" options={levels} chosen={structure?.levels.map((l) => l._id)} />
      </div>
      <Installments heads={heads} start={year?.startDate ?? ""} structure={structure} />
    </FormDialog>
  );
}
