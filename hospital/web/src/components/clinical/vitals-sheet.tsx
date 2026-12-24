"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronUp, Delete } from "lucide-react";
import { toast } from "sonner";
import { saveVitals, type VitalValues } from "@/actions/bedside";
import { Input } from "@/components/ui/input";
import type { PatientBand } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAct, useUnsaved } from "./act";
import { ClinicalSheet } from "./sheet";
import { newKey, VITAL_FIELDS, type VitalKey } from "./util";

export type VitalsTarget = { patient: PatientBand; meta?: string; appointment?: string; admission?: string };
type Draft = { target: string; requestKey: string; values: Partial<Record<VitalKey, string>>; note: string };

const EMPTY: Draft = { target: "", requestKey: "", values: {}, note: "" };
const idOf = (t: VitalsTarget | null) => (t ? `${t.patient._id}:${t.appointment ?? t.admission ?? ""}` : "");

/** Vitals on a number pad that one thumb can work. A half-filled set survives closing the sheet, and belongs only to its own patient. */
export function VitalsSheet({ target, open, onOpenChange, onSaved, submitLabel = "Save vitals" }: { target: VitalsTarget | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved?: () => void; submitLabel?: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [active, setActive] = useState<VitalKey>("tempF");
  const { pending, error, setError, act } = useAct();
  const cells = useRef<Partial<Record<VitalKey, HTMLButtonElement | null>>>({});
  const id = idOf(target);
  const live = draft.target === id ? draft : EMPTY;
  const filled = VITAL_FIELDS.filter((f) => live.values[f.key]);
  useUnsaved(filled.length > 0 || Boolean(live.note.trim()));

  useEffect(() => void cells.current[active]?.scrollIntoView({ block: "nearest" }), [active]);

  const edit = (change: Partial<Pick<Draft, "values" | "note">>) => setDraft({ ...live, target: id, requestKey: live.requestKey || newKey(), ...change });
  const move = (step: number) => {
    const at = VITAL_FIELDS.findIndex((f) => f.key === active);
    setActive(VITAL_FIELDS[(at + step + VITAL_FIELDS.length) % VITAL_FIELDS.length].key);
  };
  const press = (key: string) => {
    setError("");
    const field = VITAL_FIELDS.find((f) => f.key === active)!;
    const now = live.values[active] ?? "";
    if (key === "back") return edit({ values: { ...live.values, [active]: now.slice(0, -1) } });
    if (key === ".") {
      if (field.decimals && now && !now.includes(".")) edit({ values: { ...live.values, [active]: `${now}.` } });
      return;
    }
    const next = now === "0" ? key : now + key;
    const [whole, part = ""] = next.split(".");
    if (whole.length <= String(field.max).length && part.length <= field.decimals) edit({ values: { ...live.values, [active]: next } });
  };

  const submit = () => {
    if (!target) return;
    if (!filled.length) return setError("Enter at least one reading.");
    const wrong = filled.find((f) => !(Number(live.values[f.key]) >= f.min && Number(live.values[f.key]) <= f.max));
    if (wrong) {
      setActive(wrong.key);
      return setError(`Check ${wrong.label.toLowerCase()}. ${live.values[wrong.key]} looks like a typing mistake.`);
    }
    if (Boolean(live.values.bpSys) !== Boolean(live.values.bpDia)) {
      setActive(live.values.bpSys ? "bpDia" : "bpSys");
      return setError("Enter both blood pressure numbers.");
    }
    const values = Object.fromEntries(filled.map((f) => [f.key, Number(live.values[f.key])])) as VitalValues;
    act(() => saveVitals({ ...values, requestKey: live.requestKey, patient: target.patient._id, appointment: target.appointment, admission: target.admission, note: live.note.trim() }), () => {
      toast.success(`Vitals saved for ${target.patient.name}`);
      setDraft(EMPTY);
      setActive("tempF");
      if (onSaved) onSaved();
      else onOpenChange(false);
    });
  };

  const pad = (key: string, face: React.ReactNode, name?: string) => (
    <button key={key} type="button" aria-label={name} onClick={() => press(key)} className="press grid h-12 cursor-pointer place-items-center rounded-lg bg-raised font-display text-xl font-semibold select-none active:bg-input">{face}</button>
  );

  return (
    <ClinicalSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Vitals"
      patient={target?.patient}
      meta={target?.meta}
      error={error}
      pending={pending}
      submitLabel={submitLabel}
      onSubmit={submit}
      footer={
        <div className="mb-3 grid grid-cols-4 gap-1.5" aria-label="Number pad">
          {["1", "2", "3"].map((k) => pad(k, k))}
          {pad("back", <Delete className="size-5" />, "Delete last digit")}
          {["4", "5", "6"].map((k) => pad(k, k))}
          <button type="button" aria-label="Previous reading" onClick={() => move(-1)} className="press grid h-12 cursor-pointer place-items-center rounded-lg border border-input"><ChevronUp className="size-5" /></button>
          {["7", "8", "9"].map((k) => pad(k, k))}
          <button type="button" onClick={() => move(1)} className="press row-span-2 grid cursor-pointer place-items-center rounded-lg border border-input text-base font-semibold text-brand">Next</button>
          {pad(".", ".", "Decimal point")}
          {pad("0", "0")}
          <button type="button" onClick={() => edit({ values: { ...live.values, [active]: "" } })} className="press h-12 cursor-pointer rounded-lg text-sm">Clear</button>
        </div>
      }
    >
      <div
        className="grid grid-cols-3 gap-2"
        onKeyDown={(e) => {
          if (/^[\d.]$/.test(e.key)) press(e.key);
          else if (e.key === "Backspace") press("back");
        }}
      >
        {VITAL_FIELDS.map((f) => (
          <button
            key={f.key}
            ref={(el) => void (cells.current[f.key] = el)}
            type="button"
            aria-pressed={active === f.key}
            aria-label={`${f.label}, ${live.values[f.key] || "empty"} ${f.unit}`}
            onFocus={() => setActive(f.key)}
            onClick={() => setActive(f.key)}
            className={cn("press min-h-14 min-w-0 cursor-pointer rounded-lg border border-input px-2.5 py-1.5 text-left", active === f.key && "border-primary bg-raised ring-2 ring-primary")}
          >
            <span className="block truncate text-xs text-muted-foreground">{f.short}</span>
            <span className="flex items-baseline gap-1 leading-tight"><span className="font-display text-lg font-bold tabular-nums">{live.values[f.key] || "-"}</span><span className="truncate text-xs text-muted-foreground">{f.unit}</span></span>
          </button>
        ))}
        <Input aria-label="Note" placeholder="Note, if needed" value={live.note} maxLength={300} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => edit({ note: e.target.value })} className="col-span-2 h-14" />
      </div>
    </ClinicalSheet>
  );
}
