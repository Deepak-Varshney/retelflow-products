"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { addTaxRule, deleteTaxRule } from "@/actions/setup";
import { ConfirmButton, FormDialog, FormField, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Result } from "@/lib/base-types";
import { addDays, date, money, toPaise } from "@/lib/format";
import { LABELS, TAX_CODES, type TaxCode, type TaxRule, type TaxSlab } from "@/lib/types";
import { AmountInput } from "./controls";
import { field, guard, percent, rupees, toBps } from "./helpers";

const USED_FOR: Record<TaxCode, string> = { room: "Room nights, with meals in the plan", food: "Room service and restaurant", service: "Laundry, transport, minibar and other", none: "Charges without tax" };

function slabText(slabs: TaxSlab[]) {
  if (slabs.length === 1) return `${percent(slabs[0].rateBps)} on any amount`;
  return slabs.map((s, i) => (s.uptoPaise === null ? `${percent(s.rateBps)} above ${money(slabs[i - 1]?.uptoPaise ?? 0)}` : `${percent(s.rateBps)} up to ${money(s.uptoPaise)}`)).join(", ");
}

export function TaxRates({ rules, businessDate, editable, registered }: { rules: TaxRule[]; businessDate: string; editable: boolean; registered: boolean }) {
  return (
    <Panel title="Tax rates" flush>
      <div className="grid gap-1 px-4 pb-4 text-sm text-muted-foreground lg:px-5">
        <p>A rate applies from its start date. Bills already made do not change. Confirm rates and SAC codes with your accountant.</p>
        {!registered && <p className="font-medium text-warning">No GSTIN is saved for the hotel, so bills are made without tax.</p>}
      </div>
      <ul className="divide-y border-t">
        {TAX_CODES.map((code) => {
          const own = rules.filter((r) => r.code === code).sort((a, b) => b.from.localeCompare(a.from));
          const current = own.find((r) => r.from <= businessDate);
          return (
            <li key={code} className="px-4 py-3 lg:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-sans text-sm font-semibold tracking-normal">{LABELS[code]}</h3><p className="text-xs text-muted-foreground">{USED_FOR[code]}</p></div>
                {editable && <TaxForm code={code} base={own[0]} from={own.length ? addDays(businessDate, 1) : businessDate} first={!own.length} />}
              </div>
              {code === "food" && <p className="mt-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">A restaurant in a hotel that sold any room above ₹7,500 a day last financial year is normally taxed at 18%. Check if this rate needs changing.</p>}
              <ul className="mt-2 grid gap-1.5">
                {own.map((r) => (
                  <li key={r._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="min-w-0 flex-1"><span className="font-medium">{slabText(r.slabs)}</span><span className="block text-xs text-muted-foreground">{r.name}{r.sac && `, SAC ${r.sac}`}, from {date(r.from)}</span></span>
                    {r === current ? <StatusBadge status="now" tone="success">In use</StatusBadge> : r.from > businessDate ? <StatusBadge status="next" tone="info">Coming</StatusBadge> : <StatusBadge status="past">Past</StatusBadge>}
                    {editable && r.from > businessDate && <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Remove" title="Remove this coming rate?" text={`It was to start on ${date(r.from)}. The rate before it stays in use.`} action={() => guard(() => deleteTaxRule(r._id))} successMessage="Rate removed" />}
                  </li>
                ))}
                {!own.length && <li className="text-sm text-muted-foreground">No rate yet.</li>}
              </ul>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

type Row = { id: number; upto: string; rate: string };

function TaxForm({ code, base, from, first }: { code: TaxCode; base?: TaxRule; from: string; first: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => (base?.slabs ?? [{ uptoPaise: null, rateBps: 0 }]).map((s, id) => ({ id, upto: s.uptoPaise === null ? "" : rupees(s.uptoPaise), rate: String(s.rateBps / 100) })));
  const edit = (id: number, change: Partial<Row>) => setRows((now) => now.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const last = rows.length - 1;

  const save = async (form: FormData): Promise<Result> => {
    const slabs: TaxSlab[] = [];
    for (const [i, r] of rows.entries()) {
      const uptoPaise = i === last ? null : toPaise(r.upto);
      const rateBps = toBps(r.rate);
      if (rateBps === null || rateBps > 10_000) return { success: false, message: "Enter each rate from 0 to 100 percent." };
      if (i !== last && !uptoPaise) return { success: false, message: "Enter the amount each slab goes up to." };
      const before = slabs[i - 1]?.uptoPaise ?? 0;
      if (uptoPaise !== null && uptoPaise <= before) return { success: false, message: "Each slab must go higher than the one before it." };
      slabs.push({ uptoPaise, rateBps });
    }
    const result = await guard(() => addTaxRule({ code, name: field(form, "name"), sac: field(form, "sac"), from: field(form, "from"), slabs }));
    return result.success ? { success: true, message: "Tax rate added" } : result;
  };

  return (
    <FormDialog trigger={<Button variant="outline" size="sm">{first ? "Add rate" : "New rate"}</Button>} title={`${LABELS[code]}: new tax rate`} description={first ? undefined : "It takes over on its start date. The rate in use now stays until then."} action={save} submitLabel="Add rate">
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Name" name="name"><Input id="name" name="name" required maxLength={60} defaultValue={base?.name ?? LABELS[code]} className="h-9" /></FormField>
        <FormField label="SAC" name="sac"><Input id="sac" name="sac" inputMode="numeric" pattern="[0-9]{4,6}" title="4 to 6 digits" required={code !== "none"} defaultValue={base?.sac} className="h-9" /></FormField>
      </div>
      <FormField label="Starts on" name="from"><Input id="from" name="from" type="date" required min={first ? undefined : from} defaultValue={from} className="h-9 w-44" /></FormField>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Rates by price before tax</p>
        {rows.map((r, i) => (
          <div key={r.id} className="grid grid-cols-[1fr_6rem_2.75rem] items-center gap-2">
            {i === last ? <span className="text-sm text-muted-foreground">{rows.length === 1 ? "Any amount" : "Above that"}</span> : <AmountInput id={`upto-${r.id}`} aria-label="Up to" placeholder="Up to" value={r.upto} onChange={(e) => edit(r.id, { upto: e.target.value })} />}
            <div className="relative"><Input aria-label="Rate in percent" inputMode="decimal" required value={r.rate} onChange={(e) => edit(r.id, { rate: e.target.value })} className="h-9 pr-7" /><span aria-hidden className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span></div>
            {i !== last && <Button type="button" variant="ghost" size="icon" aria-label="Remove this slab" onClick={() => setRows((now) => now.filter((x) => x.id !== r.id))}><X /></Button>}
          </div>
        ))}
        {rows.length < 5 && <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setRows((now) => [{ id: Math.max(...now.map((r) => r.id)) + 1, upto: "", rate: "" }, ...now])}><Plus />Add a slab</Button>}
      </div>
    </FormDialog>
  );
}
