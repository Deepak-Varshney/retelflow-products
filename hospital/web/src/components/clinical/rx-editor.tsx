"use client";

import { useState } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { FREQUENCY_CHIPS, MEDICINE_FORMS, ROUTES, TIMING_CHIPS, type AllergyWarning, type MedicineForm, type Route, type RxItem } from "@/lib/types";
import { useUnsaved } from "./act";
import { AllergyWarnings } from "./allergy-warnings";
import { MedicineSearch } from "./medicine-search";
import { asOptions, Chips, ClinicalSheet } from "./sheet";
import { ROUTE_LABELS } from "./util";

export const missingIn = (item: RxItem) => [!item.name.trim() && "name", !item.dose.trim() && "dose", !item.frequency.trim() && "frequency"].filter((x): x is string => Boolean(x));

/** "1 tablet, by mouth, 1-0-1, after food, 5 days" */
export const itemLine = (i: RxItem) => [i.dose, ROUTE_LABELS[i.route].toLowerCase(), i.frequency, i.timing.toLowerCase(), i.durationDays && `${i.durationDays} ${i.durationDays === 1 ? "day" : "days"}`].filter(Boolean).join(", ");

export function RxList({ items }: { items: RxItem[] }) {
  return (
    <ol className="divide-y">
      {items.map((item, i) => (
        <li key={i} className="py-2.5 first:pt-0 last:pb-0">
          <p className="font-semibold break-words">{item.name} {item.strength}</p>
          <p className="text-sm">{itemLine(item)}</p>
          {item.instructions && <p className="text-sm text-muted-foreground">{item.instructions}</p>}
        </li>
      ))}
    </ol>
  );
}

type Draft = Omit<RxItem, "route"> & { route: Route | "" };

/** Medicines on a prescription, template or discharge summary. Doses and frequencies are always the doctor's own. */
export function RxEditor({ items, onChange, warnings = [], actions }: { items: RxItem[]; onChange: (items: RxItem[]) => void; warnings?: AllergyWarning[]; actions?: React.ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  useUnsaved(open && draft !== null);

  const start = (index: number | null) => {
    setAt(index);
    // Reopening "Add medicine" keeps one that was started and not added.
    if (index !== null) setDraft(items[index]);
    else if (at !== null) setDraft(null);
    setError("");
    setOpen(true);
  };
  const put = (part: Partial<Draft>) => draft && setDraft({ ...draft, ...part });
  const save = () => {
    if (!draft) return;
    const { route } = draft;
    if (!draft.name.trim()) return setError("Enter the medicine name.");
    if (!draft.dose.trim()) return setError("Enter the dose.");
    if (!route) return setError("Choose how it is given.");
    if (!draft.frequency.trim()) return setError("Choose or type how often.");
    const item: RxItem = { ...draft, route, name: draft.name.trim(), dose: draft.dose.trim(), frequency: draft.frequency.trim(), instructions: draft.instructions.trim() };
    onChange(at === null ? [...items, item] : items.map((x, i) => (i === at ? item : x)));
    setDraft(null);
    setOpen(false);
  };

  return (
    <div className="grid gap-3">
      <AllergyWarnings warnings={warnings} />
      {items.length > 0 && (
        <ol className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((item, i) => {
            const missing = missingIn(item);
            return (
              <li key={i} className="row-in flex items-stretch">
                <button type="button" onClick={() => start(i)} className="flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-2.5 text-left active:bg-raised lg:hover:bg-raised">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words">{item.name} {item.strength}</span>
                    <span className="block text-sm">{itemLine(item)}</span>
                    {item.instructions && <span className="block text-sm text-muted-foreground">{item.instructions}</span>}
                    {missing.length > 0 && <span className="block text-sm font-medium text-warning">Add {missing.join(" and ")} before signing</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
                <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onChange(items.filter((_, x) => x !== i))} className="grid w-12 shrink-0 cursor-pointer place-items-center border-l text-muted-foreground active:bg-raised"><Trash2 className="size-4" /></button>
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="lg" variant={items.length ? "outline" : "default"} onClick={() => start(null)}><Plus />Add medicine</Button>
        {actions}
      </div>

      <ClinicalSheet
        open={open}
        onOpenChange={setOpen}
        title={at === null ? "Add medicine" : "Change medicine"}
        error={error}
        submitLabel={draft ? (at === null ? "Add to list" : "Save medicine") : undefined}
        onSubmit={save}
      >
        {!draft ? (
          <MedicineSearch onPick={(m) => setDraft({ ...m, dose: "", route: "", frequency: "", timing: "", durationDays: null, instructions: "" })} />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-raised py-2 pr-2 pl-4">
              <p className="min-w-0 font-display text-lg leading-tight font-bold break-words">{draft.name} {draft.medicine && draft.strength}</p>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Change</Button>
            </div>
            {!draft.medicine && (
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Strength" name="rx-strength"><Input id="rx-strength" value={draft.strength} maxLength={40} onChange={(e) => put({ strength: e.target.value })} className="h-11" /></FormField>
                <FormField label="Form" name="rx-form">
                  <NativeSelect id="rx-form" value={draft.form} onChange={(e) => put({ form: e.target.value as MedicineForm })} className="w-full [&>select]:h-11">{MEDICINE_FORMS.map((f) => <NativeSelectOption key={f} value={f}>{label(f)}</NativeSelectOption>)}</NativeSelect>
                </FormField>
              </div>
            )}
            <FormField label="Dose" name="rx-dose"><Input id="rx-dose" value={draft.dose} maxLength={60} placeholder="As you want it printed" onChange={(e) => put({ dose: e.target.value })} className="h-11" /></FormField>
            <FormField label="How often" name="rx-frequency">
              <Chips label="How often" value={draft.frequency} options={asOptions(FREQUENCY_CHIPS)} onChange={(frequency) => put({ frequency })} />
              <Input id="rx-frequency" value={draft.frequency} maxLength={60} placeholder="Or type it" onChange={(e) => put({ frequency: e.target.value })} className="h-11" />
            </FormField>
            <FormField label="Given" name="rx-route">
              <NativeSelect id="rx-route" value={draft.route} onChange={(e) => put({ route: e.target.value as Route })} className="w-full [&>select]:h-11">
                <NativeSelectOption value="">Choose how it is given</NativeSelectOption>
                {ROUTES.map((r) => <NativeSelectOption key={r} value={r}>{ROUTE_LABELS[r]}</NativeSelectOption>)}
              </NativeSelect>
            </FormField>
            <FormField label="With food" name="rx-timing"><Chips label="With food" value={draft.timing} options={asOptions(TIMING_CHIPS)} onChange={(timing) => put({ timing: timing === draft.timing ? "" : timing })} /></FormField>
            <FormField label="For how many days" name="rx-days"><Input id="rx-days" inputMode="numeric" value={draft.durationDays ?? ""} onChange={(e) => put({ durationDays: Math.min(365, Number(e.target.value.replace(/\D/g, "").slice(0, 3))) || null })} className="h-11 w-28" /></FormField>
            <FormField label="Instructions" name="rx-note"><Input id="rx-note" value={draft.instructions} maxLength={200} onChange={(e) => put({ instructions: e.target.value })} className="h-11" /></FormField>
          </>
        )}
      </ClinicalSheet>
    </div>
  );
}
