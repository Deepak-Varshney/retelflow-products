"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { saveAllergies, saveConditions } from "@/actions/chart";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { ALLERGY_SEVERITIES, type Allergy, type AllergySeverity, type Patient, type PatientBand } from "@/lib/types";
import { useAct, useUnsaved } from "./act";
import { Chips, ClinicalSheet } from "./sheet";

type Sheet = { open: boolean; onOpenChange: (open: boolean) => void; path: string };
const BLANK: Allergy = { substance: "", reaction: "", severity: "unknown" };

/** Records the patient's own answer about allergies. `onSaved` receives the updated patient. */
export function AllergySheet({ patient, open, onOpenChange, path, onSaved, reason }: Sheet & { patient: PatientBand; onSaved?: (patient: Patient) => void; reason?: string }) {
  const [answer, setAnswer] = useState<"none_known" | "listed" | "">(patient.allergyStatus === "listed" || patient.allergyStatus === "none_known" ? patient.allergyStatus : "");
  const [list, setList] = useState<Allergy[]>(patient.allergies.length ? patient.allergies : [BLANK]);
  const [touched, setTouched] = useState(false);
  const { pending, error, setError, act } = useAct();
  useUnsaved(touched);
  const change = (i: number, part: Partial<Allergy>) => {
    setTouched(true);
    setList(list.map((a, at) => (at === i ? { ...a, ...part } : a)));
  };
  const submit = () => {
    if (!answer) return setError("Choose the patient's answer.");
    const named = list.map((a) => ({ ...a, substance: a.substance.trim(), reaction: a.reaction.trim() })).filter((a) => a.substance);
    if (answer === "listed" && !named.length) return setError("Write what the patient is allergic to.");
    act(() => saveAllergies(patient._id, path, answer, answer === "listed" ? named : []), (saved) => {
      toast.success("Allergies saved");
      setTouched(false);
      onOpenChange(false);
      onSaved?.(saved);
    });
  };
  return (
    <ClinicalSheet open={open} onOpenChange={onOpenChange} title="Ask about allergies" description={reason ?? "Ask the patient or the person with them."} patient={patient} error={error} pending={pending} submitLabel="Save answer" onSubmit={submit}>
      <Chips label="Answer" value={answer} options={[{ value: "none_known", label: "No known allergies" }, { value: "listed", label: "Has an allergy" }]} onChange={(v) => { setAnswer(v); setTouched(true); setError(""); }} />
      {answer === "none_known" && patient.allergies.length > 0 && <p className="text-sm font-medium text-warning">Saving this removes {patient.allergies.map((a) => a.substance).join(", ")} from the record.</p>}
      {answer === "listed" && (
        <>
          {list.map((a, i) => (
            <fieldset key={i} className="grid gap-3 rounded-xl border p-3">
              <legend className="sr-only">Allergy {i + 1}</legend>
              <div className="flex gap-1">
                <Input aria-label="Allergic to" placeholder="Allergic to" value={a.substance} maxLength={80} onChange={(e) => change(i, { substance: e.target.value })} className="h-11" />
                {list.length > 1 && <Button type="button" variant="ghost" size="icon-lg" aria-label="Remove this allergy" onClick={() => { setTouched(true); setList(list.filter((_, at) => at !== i)); }}><X /></Button>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input aria-label="What happened" placeholder="What happened" value={a.reaction} maxLength={120} onChange={(e) => change(i, { reaction: e.target.value })} className="h-11" />
                <NativeSelect aria-label="How serious" value={a.severity} onChange={(e) => change(i, { severity: e.target.value as AllergySeverity })} className="w-full [&>select]:h-11">
                  {ALLERGY_SEVERITIES.map((s) => <NativeSelectOption key={s} value={s}>{s === "unknown" ? "Seriousness not known" : label(s)}</NativeSelectOption>)}
                </NativeSelect>
              </div>
            </fieldset>
          ))}
          <Button type="button" variant="outline" size="lg" onClick={() => setList([...list, BLANK])}><Plus />Add another</Button>
        </>
      )}
    </ClinicalSheet>
  );
}

/** Long-term conditions, one per line. */
export function ConditionsSheet({ patient, conditions, open, onOpenChange, path, onSaved }: Sheet & { patient: PatientBand; conditions: string[]; onSaved?: (patient: Patient) => void }) {
  const [list, setList] = useState(conditions);
  const [touched, setTouched] = useState(false);
  const { pending, error, act } = useAct();
  useUnsaved(touched);
  return (
    <ClinicalSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Long-term conditions"
      patient={patient}
      error={error}
      pending={pending}
      submitLabel="Save conditions"
      onSubmit={() => act(() => saveConditions(patient._id, path, list), (saved) => { toast.success("Conditions saved"); setTouched(false); onOpenChange(false); onSaved?.(saved); })}
    >
      <FormField label="Add a condition" name="condition"><TagInput id="condition" values={list} onChange={(next) => { setList(next); setTouched(true); }} placeholder="Type one and press Add" /></FormField>
    </ClinicalSheet>
  );
}

/** Short texts added one at a time. What is typed counts even without pressing Add. */
export function TagInput({ id, values, onChange, placeholder, readOnly }: { id: string; values: string[]; onChange: (values: string[]) => void; placeholder?: string; readOnly?: boolean }) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const add = () => {
    const value = text.trim();
    if (value && !values.some((v) => v.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
    setText("");
  };
  // iOS keeps the field focused when a button is tapped, so blur alone would drop the last word.
  useEffect(() => {
    if (!text.trim()) return;
    const outside = (event: PointerEvent) => !box.current?.contains(event.target as Node) && add();
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  });
  return (
    <div ref={box} className="grid gap-2">
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v} className="row-in flex min-h-11 max-w-full items-center rounded-lg bg-raised pl-3 text-sm font-medium lg:min-h-9">
              <span className="min-w-0 py-1 break-words">{v}</span>
              {readOnly ? <span className="w-3" /> : <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="press grid size-11 shrink-0 cursor-pointer place-items-center text-muted-foreground lg:size-9"><X className="size-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div className="flex gap-2">
          <Input id={id} value={text} maxLength={160} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} className="h-11 bg-card" enterKeyHint="done" />
          <Button type="button" variant="outline" size="lg" onMouseDown={(e) => e.preventDefault()} onClick={add} disabled={!text.trim()}>Add</Button>
        </div>
      )}
    </div>
  );
}
