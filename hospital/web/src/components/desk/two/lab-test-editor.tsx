"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveLabTest } from "@/actions/lab";
import { FormField, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { RESULT_KINDS, SEXES, type LabParameter, type LabRange, type LabTest, type ResultKind } from "@/lib/types";
import { readRupees } from "./sale-types";

const DAYS = { days: 1, months: 30, years: 365 } as const;
type AgeUnit = keyof typeof DAYS;
/** An age range with no upper end. */
const OPEN = 150 * 365;

type RangeDraft = { id: number; sex: LabRange["sex"]; from: string; to: string; unit: AgeUnit; low: string; high: string; criticalLow: string; criticalHigh: string; text: string };
type ParamDraft = { id: number; key: string; name: string; unit: string; kind: ResultKind; choices: string; decimals: string; ranges: RangeDraft[] };

let count = 0;
const next = () => ++count;
const num = (n: number | null) => (n === null ? "" : String(n));

function draftRange(r?: LabRange): RangeDraft {
  if (!r) return { id: next(), sex: "any", from: "", to: "", unit: "years", low: "", high: "", criticalLow: "", criticalHigh: "", text: "" };
  const open = r.ageToDays >= OPEN;
  const unit = (["years", "months", "days"] as const).find((u) => r.ageFromDays % DAYS[u] === 0 && (open || r.ageToDays % DAYS[u] === 0)) ?? "days";
  return { id: next(), sex: r.sex, from: r.ageFromDays ? String(r.ageFromDays / DAYS[unit]) : "", to: open ? "" : String(r.ageToDays / DAYS[unit]), unit, low: num(r.low), high: num(r.high), criticalLow: num(r.criticalLow), criticalHigh: num(r.criticalHigh), text: r.text };
}
const draftParam = (p?: LabParameter): ParamDraft => ({ id: next(), key: p?.key ?? "", name: p?.name ?? "", unit: p?.unit ?? "", kind: p?.kind ?? "number", choices: p?.choices.join(", ") ?? "", decimals: String(p?.decimals ?? 1), ranges: p ? p.ranges.map((r) => draftRange(r)) : [draftRange()] });

const readNumber = (text: string) => (!text.trim() ? null : Number.isFinite(Number(text)) ? Number(text) : undefined);

/** The API shape, or a sentence about what is wrong. */
function readParams(drafts: ParamDraft[]): LabParameter[] | string {
  const out: LabParameter[] = [];
  for (const d of drafts) {
    const name = d.name.trim();
    if (!name) return "Every result line needs a name";
    const choices = d.choices.split(",").map((c) => c.trim()).filter(Boolean);
    if (d.kind === "choice" && choices.length < 2) return `${name}: write at least two choices, separated by commas`;
    let key = d.key || name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "result";
    for (let i = 2; !d.key && (out.some((p) => p.key === key) || drafts.some((x) => x.key === key)); i++) key = `${key.replace(/_\d+$/, "")}_${i}`;
    const ranges: LabRange[] = [];
    for (const r of d.ranges) {
      const [from, to, low, high, criticalLow, criticalHigh] = [r.from, r.to, r.low, r.high, r.criticalLow, r.criticalHigh].map(readNumber);
      if ([from, to, low, high, criticalLow, criticalHigh].includes(undefined)) return `${name}: ranges and ages must be numbers`;
      const ageFromDays = Math.round((from ?? 0) * DAYS[r.unit]);
      const ageToDays = to === null ? OPEN : Math.round(to! * DAYS[r.unit]);
      const limits = [criticalLow, low, high, criticalHigh].filter((n): n is number => typeof n === "number");
      if (ageFromDays > ageToDays) return `${name}: the ages are the wrong way round`;
      if (limits.some((n, i) => i > 0 && n < limits[i - 1])) return `${name}: limits must go up from critical low to critical high`;
      if (limits.length || r.text.trim()) ranges.push({ sex: r.sex, ageFromDays, ageToDays, low: low ?? null, high: high ?? null, criticalLow: criticalLow ?? null, criticalHigh: criticalHigh ?? null, text: r.text.trim() });
    }
    out.push({ key, name, unit: d.unit.trim(), kind: d.kind, choices: d.kind === "choice" ? choices : [], decimals: Math.max(0, Math.min(4, Math.trunc(Number(d.decimals) || 0))), ranges });
  }
  return out;
}

function Small({ name, id, ...props }: { name: string; id: string } & React.ComponentProps<"input">) {
  return <div className="min-w-0"><label htmlFor={id} className="mb-1 block truncate text-xs text-muted-foreground">{name}</label><Input id={id} autoComplete="off" {...props} /></div>;
}

function ParamEditor({ param, onChange, onRemove }: { param: ParamDraft; onChange: (change: Partial<ParamDraft>) => void; onRemove: () => void }) {
  const id = `param-${param.id}`;
  const range = (rangeId: number, change: Partial<RangeDraft>) => onChange({ ranges: param.ranges.map((r) => (r.id === rangeId ? { ...r, ...change } : r)) });
  return (
    <li className="rounded-xl border p-3">
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_5.5rem_2.5rem]">
        <div className="col-span-2 sm:col-span-1"><Small id={`${id}-name`} name="Result name" value={param.name} maxLength={80} onChange={(e) => onChange({ name: e.target.value })} /></div>
        <Small id={`${id}-unit`} name="Unit" value={param.unit} maxLength={20} onChange={(e) => onChange({ unit: e.target.value })} />
        <div><label htmlFor={`${id}-kind`} className="mb-1 block text-xs text-muted-foreground">Type</label><NativeSelect id={`${id}-kind`} value={param.kind} onChange={(e) => onChange({ kind: e.target.value as ResultKind })} className="w-full">{RESULT_KINDS.map((k) => <NativeSelectOption key={k} value={k}>{label(k)}</NativeSelectOption>)}</NativeSelect></div>
        <Small id={`${id}-decimals`} name="Decimals" inputMode="numeric" disabled={param.kind !== "number"} value={param.decimals} onChange={(e) => onChange({ decimals: e.target.value })} />
        <Button size="icon" variant="ghost" aria-label={`Remove ${param.name || "this result"}`} onClick={onRemove} className="justify-self-end"><Trash2 /></Button>
      </div>
      {param.kind === "choice" && <div className="mt-3"><Small id={`${id}-choices`} name="Choices, separated by commas" value={param.choices} maxLength={300} onChange={(e) => onChange({ choices: e.target.value })} /></div>}
      <ul className="mt-3 grid gap-3">
        {param.ranges.map((r) => (
          <li key={r.id} className="grid grid-cols-4 items-end gap-2 rounded-lg bg-muted/60 p-2.5 sm:grid-cols-[5.5rem_3.5rem_3.5rem_5.5rem_repeat(4,minmax(0,1fr))_2.5rem]">
            <div className="col-span-2 sm:col-span-1"><label htmlFor={`${r.id}-sex`} className="mb-1 block text-xs text-muted-foreground">For</label><NativeSelect id={`${r.id}-sex`} value={r.sex} onChange={(e) => range(r.id, { sex: e.target.value as LabRange["sex"] })} className="w-full"><NativeSelectOption value="any">Anyone</NativeSelectOption>{SEXES.map((s) => <NativeSelectOption key={s} value={s}>{label(s)}</NativeSelectOption>)}</NativeSelect></div>
            <Small id={`${r.id}-from`} name="Age from" inputMode="decimal" placeholder="0" value={r.from} onChange={(e) => range(r.id, { from: e.target.value })} />
            <Small id={`${r.id}-to`} name="to" inputMode="decimal" placeholder="any" value={r.to} onChange={(e) => range(r.id, { to: e.target.value })} />
            <div className="col-span-2 sm:col-span-1"><label htmlFor={`${r.id}-ageunit`} className="mb-1 block text-xs text-muted-foreground">Age in</label><NativeSelect id={`${r.id}-ageunit`} value={r.unit} onChange={(e) => range(r.id, { unit: e.target.value as AgeUnit })} className="w-full">{(["years", "months", "days"] as const).map((u) => <NativeSelectOption key={u} value={u}>{label(u)}</NativeSelectOption>)}</NativeSelect></div>
            {param.kind === "number" && (
              <>
                <Small id={`${r.id}-clow`} name="Critical low" inputMode="decimal" value={r.criticalLow} onChange={(e) => range(r.id, { criticalLow: e.target.value })} />
                <Small id={`${r.id}-low`} name="Low" inputMode="decimal" value={r.low} onChange={(e) => range(r.id, { low: e.target.value })} />
                <Small id={`${r.id}-high`} name="High" inputMode="decimal" value={r.high} onChange={(e) => range(r.id, { high: e.target.value })} />
                <Small id={`${r.id}-chigh`} name="Critical high" inputMode="decimal" value={r.criticalHigh} onChange={(e) => range(r.id, { criticalHigh: e.target.value })} />
              </>
            )}
            <div className="col-span-3 sm:order-last sm:col-span-full"><Small id={`${r.id}-text`} name="Range in words, printed instead of the numbers" value={r.text} maxLength={120} onChange={(e) => range(r.id, { text: e.target.value })} /></div>
            <Button size="icon" variant="ghost" aria-label="Remove this range" onClick={() => onChange({ ranges: param.ranges.filter((x) => x.id !== r.id) })} className="justify-self-end sm:col-start-9 sm:row-start-1"><Trash2 /></Button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => onChange({ ranges: [...param.ranges, draftRange()] })}><Plus />Add a range</Button>
    </li>
  );
}

function Editor({ test, close }: { test?: LabTest; close: () => void }) {
  const [params, setParams] = useState(() => (test?.parameters.length ? test.parameters.map((p) => draftParam(p)) : [draftParam()]));
  const [active, setActive] = useState(test?.active ?? true);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const pricePaise = value("price") ? readRupees(value("price")) : null;
    if (pricePaise === null) return setError("Enter the price in rupees, for example 350");
    if (!params.length) return setError("Add at least one result line");
    const parameters = readParams(params);
    if (typeof parameters === "string") return setError(parameters);
    setError("");
    start(async () => {
      const result = await saveLabTest(test?._id ?? null, { name: value("name"), code: value("code").toUpperCase(), department: value("department"), sampleType: value("sampleType"), pricePaise, active, parameters }).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "Could not save. Try again.");
      toast.success("Test saved");
      close();
    });
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 grid-cols-1 gap-5 overflow-y-auto px-5 pt-1 pb-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Test name" name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={test?.name} maxLength={120} required className="h-9" /></FormField>
          <FormField label="Code" name="code"><Input id="code" name="code" defaultValue={test?.code} maxLength={20} required className="h-9 uppercase" /></FormField>
          <FormField label="Sample" name="sampleType"><Input id="sampleType" name="sampleType" defaultValue={test?.sampleType} placeholder="Blood, EDTA tube" maxLength={60} required className="h-9" /></FormField>
          <FormField label="Department" name="department"><Input id="department" name="department" defaultValue={test?.department} maxLength={60} className="h-9" /></FormField>
          <FormField label="Price ₹" name="price"><Input id="price" name="price" inputMode="decimal" defaultValue={test ? test.pricePaise / 100 : ""} required className="h-9" /></FormField>
        </div>
        <div>
          <h3 className="text-sm font-semibold">Results on the report</h3>
          <p className="mt-0.5 mb-3 text-xs text-muted-foreground">Leave a limit empty when it does not apply. Orders already made keep the ranges they were made with.</p>
          <ul className="grid gap-3">
            {params.map((p) => <ParamEditor key={p.id} param={p} onChange={(change) => setParams((all) => all.map((x) => (x.id === p.id ? { ...x, ...change } : x)))} onRemove={() => setParams(params.filter((x) => x.id !== p.id))} />)}
          </ul>
          <Button variant="outline" className="mt-3" onClick={() => setParams([...params, draftParam()])}><Plus />Add a result line</Button>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm lg:min-h-8"><Checkbox checked={active} onCheckedChange={(on) => setActive(on)} />Can be ordered</label>
      </div>
      <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="mb-3 text-sm font-medium text-warning">{error}</p>}
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:ml-auto sm:flex sm:w-auto sm:min-w-28">{pending ? "Saving" : "Save test"}</Button>
      </div>
    </form>
  );
}

export function LabTestEditor({ test, trigger }: { test?: LabTest; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog wide trigger={trigger} title={test ? test.name : "Add a lab test"} open={open} onOpenChange={setOpen}>
      <Editor test={test} close={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}
