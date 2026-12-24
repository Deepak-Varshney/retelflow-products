"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { createLabOrder, searchLabDoctors, searchLabPatients, searchLabTests } from "@/actions/lab";
import { FormField, Picker, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { LabTestOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newKey } from "./keys";

const findPatients = async (query: string) => (await searchLabPatients(query)).map((p) => ({ value: p._id, label: `${p.name}, ${p.age}`, hint: p.uhid }));
const findDoctors = async (query: string) => (await searchLabDoctors(query)).map((d) => ({ value: d._id, label: d.name, hint: d.department }));

function TestPicker({ chosen, onAdd }: { chosen: LabTestOption[]; onAdd: (test: LabTestOption) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: LabTestOption[] }>({ query: "", items: [] });
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const term = query.trim();
  const items = found.items.filter((t) => !chosen.some((c) => c._id === t._id));
  const ready = term.length >= 2 && found.query === term;
  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await searchLabTests(term).catch(() => []);
      if (!current) return;
      setFound({ query: term, items: result });
      setActive(0);
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term]);
  const pick = (test: LabTestOption) => {
    onAdd(test);
    setQuery("");
    input.current?.focus();
  };
  return (
    <div>
      <Input
        ref={input}
        id="lab-tests"
        role="combobox"
        aria-expanded={ready}
        aria-controls={listId}
        aria-activedescendant={ready && items[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Type a test name or code"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!e.repeat && ready && items[active]) pick(items[active]);
          } else if (ready && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setActive(Math.max(0, Math.min(items.length - 1, active + (e.key === "ArrowDown" ? 1 : -1))));
          }
        }}
        className="h-9"
      />
      <ul id={listId} role="listbox" className={cn("mt-1 max-h-52 overflow-y-auto rounded-lg border bg-popover", !ready && "hidden")}>
        {items.map((t, i) => (
          <li key={t._id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
            <button type="button" tabIndex={-1} onClick={() => pick(t)} className={cn("flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 text-left text-sm hover:bg-muted", i === active && "bg-muted")}>
              <span className="min-w-0"><span className="block truncate">{t.name}</span><span className="block text-xs text-muted-foreground">{[t.code, t.sampleType].filter(Boolean).join(", ")}</span></span>
              <span className="shrink-0 tabular-nums">{money(t.pricePaise)}</span>
            </button>
          </li>
        ))}
        {!items.length && <li className="px-3 py-3 text-sm text-muted-foreground">No other test matches</li>}
      </ul>
    </div>
  );
}

function OrderForm({ close }: { close: () => void }) {
  const [requestKey] = useState(newKey);
  const [tests, setTests] = useState<LabTestOption[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [doctor, setDoctor] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const add = useCallback((test: LabTestOption) => setTests((all) => (all.some((t) => t._id === test._id) ? all : [...all, test])), []);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    if (!value("patient")) return setError("Choose the patient");
    if (!tests.length) return setError("Add at least one test");
    setError("");
    start(async () => {
      const result = await createLabOrder({ requestKey, patient: value("patient"), doctor: value("doctor") || undefined, referredBy: value("referredBy") || undefined, tests: tests.map((t) => t._id), priority: urgent ? "urgent" : "routine", clinicalNote: value("clinicalNote") }).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "No answer from the server. Save again, the order will be made once.");
      toast.success(`${result.data?.orderNo ?? "Order"} is ready for the sample`);
      close();
    });
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-5">
        <FormField label="Patient" name="patient" hint="A new patient is registered at reception first."><Picker name="patient" search={findPatients} placeholder="Name, phone or UHID" /></FormField>
        <FormField label="Tests" name="lab-tests">
          <TestPicker chosen={tests} onAdd={add} />
          {tests.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {tests.map((t) => (
                <li key={t._id} className="flex items-center gap-3 pl-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="tabular-nums">{money(t.pricePaise)}</span>
                  <button type="button" aria-label={`Remove ${t.name}`} onClick={() => setTests(tests.filter((x) => x._id !== t._id))} className="grid size-11 cursor-pointer place-items-center text-muted-foreground hover:text-foreground lg:size-9"><X className="size-4" /></button>
                </li>
              ))}
              <li className="flex justify-between px-3 py-2 text-sm font-semibold"><span>Total</span><span className="tabular-nums">{money(tests.reduce((sum, t) => sum + t.pricePaise, 0))}</span></li>
            </ul>
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Doctor here" name="doctor" hint="Gets the results in their list"><Picker name="doctor" search={findDoctors} placeholder="Doctor's name" onPick={(o) => setDoctor(Boolean(o))} /></FormField>
          {!doctor && <FormField label="Or referred by" name="referredBy"><Input id="referredBy" name="referredBy" maxLength={100} autoComplete="off" className="h-9" /></FormField>}
        </div>
        <FormField label="Note for the lab" name="clinicalNote"><Input id="clinicalNote" name="clinicalNote" maxLength={300} autoComplete="off" className="h-9" /></FormField>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm lg:min-h-8"><Checkbox checked={urgent} onCheckedChange={(on) => setUrgent(on)} />Urgent, goes to the top of the list</label>
      </div>
      <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="mb-3 text-sm font-medium text-warning">{error}</p>}
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:ml-auto sm:flex sm:w-auto sm:min-w-32">{pending ? "Saving" : "Order tests"}</Button>
      </div>
    </form>
  );
}

export function NewLabOrder() {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog trigger={<Button size="lg"><Plus />New order</Button>} title="Order lab tests" open={open} onOpenChange={setOpen}>
      <OrderForm close={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}
