"use client";

import { useEffect, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { searchPatients } from "@/actions/patients";
import { StatusBadge } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { PatientRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { patientMeta, phoneText } from "./text";

export type StartWith = { name?: string; phone?: string };

/** What was typed is reused in the new patient form: digits as the phone, letters as the name. */
const startFrom = (term: string): StartWith => {
  if (/^UH\d+$/i.test(term)) return {};
  return /^[+\d\s-]+$/.test(term) ? { phone: term } : { name: term };
};

/** Search for a patient, or go on to register one. Arrow keys move, Enter picks. */
export function FindPatient({ onPick, onNew, focus }: { onPick: (patient: PatientRow) => void; onNew: (start: StartWith) => void; focus?: boolean }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ term: string; rows: PatientRow[] }>({ term: "", rows: [] });
  const [active, setActive] = useState(0);
  const term = query.trim();
  const long = term.length >= 3;
  const ready = long && found.term === term;
  const rows = ready ? found.rows : [];

  useEffect(() => {
    if (focus) document.getElementById("find-patient")?.focus();
  }, [focus]);

  useEffect(() => {
    if (!long) return;
    let current = true;
    const timer = setTimeout(async () => {
      const next = await searchPatients(term).catch(() => []);
      if (!current) return;
      setFound({ term, rows: next });
      setActive(0);
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, long]);

  const pick = (index: number) => (index < rows.length ? onPick(rows[index]) : onNew(startFrom(term)));

  return (
    <div>
      <label htmlFor="find-patient" className="mb-1.5 flex items-center justify-between text-sm font-medium">
        Who is here?
        <kbd className="hidden rounded border bg-muted px-1.5 font-sans text-xs font-normal text-muted-foreground lg:block">/</kbd>
      </label>
      <div className="relative">
        {long && !ready ? <Spinner className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /> : <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
        <Input
          id="find-patient"
          role="combobox"
          aria-expanded={ready}
          aria-controls="find-patient-list"
          aria-activedescendant={ready ? `find-patient-${active}` : undefined}
          autoComplete="off"
          placeholder="Phone, name or UHID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (ready) pick(active);
            } else if (e.key === "Escape") setQuery("");
            else if (ready && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              setActive((i) => Math.max(0, Math.min(rows.length, i + (e.key === "ArrowDown" ? 1 : -1))));
            }
          }}
          className="h-11 pl-9"
        />
      </div>
      <ul id="find-patient-list" role="listbox" aria-label="Patients" className={cn("mt-2 max-h-80 overflow-y-auto rounded-lg border", !ready && "hidden")}>
        {rows.map((row, i) => (
          <li key={row._id} id={`find-patient-${i}`} role="option" aria-selected={i === active} onClick={() => pick(i)} className={cn("flex min-h-12 cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm hover:bg-muted", i === active && "bg-brand-soft hover:bg-brand-soft")}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{row.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{patientMeta(row)}, {phoneText(row.phone)}</span>
            </span>
            {row.admitted && <StatusBadge status="admitted" />}
          </li>
        ))}
        <li id={`find-patient-${rows.length}`} role="option" aria-selected={active === rows.length} onClick={() => pick(rows.length)} className={cn("flex min-h-12 cursor-pointer items-center gap-2.5 px-3 text-sm font-medium text-brand hover:bg-muted", active === rows.length && "bg-brand-soft hover:bg-brand-soft")}>
          <UserPlus className="size-4" />
          {rows.length ? "None of these, register a new patient" : "No match, register a new patient"}
        </li>
      </ul>
      {!long && (
        <button type="button" onClick={() => onNew({})} className="press mt-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg text-sm font-medium text-brand hover:underline lg:min-h-9">
          <UserPlus className="size-4" />New patient
        </button>
      )}
    </div>
  );
}
