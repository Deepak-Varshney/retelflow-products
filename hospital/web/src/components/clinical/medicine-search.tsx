"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { searchMedicines } from "@/actions/consult";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { Result } from "@/lib/base-types";
import type { MedicineOption } from "@/lib/types";
import { safely } from "./act";

/** Searches while typing and keeps the last answer on screen until the next one arrives. */
export function useSearch<T>(find: (q: string) => Promise<Result<T[]>>) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: T[]; error: string }>({ query: "", items: [], error: "" });
  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await safely(() => find(term));
      if (current) setFound({ query: term, items: result.success ? (result.data ?? []) : [], error: result.success ? "" : "Search did not work. Check your connection." });
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, find]);
  const ready = term.length >= 2;
  return { query, setQuery, term, ready, searching: ready && found.query !== term, items: ready ? found.items : [], error: ready ? found.error : "" };
}

export function SearchField({ id, label, query, onChange, searching, autoFocus }: { id: string; label: string; query: string; onChange: (query: string) => void; searching: boolean; autoFocus?: boolean }) {
  return (
    <div className="relative">
      {searching ? <Spinner className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /> : <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
      <Input id={id} type="search" aria-label={label} placeholder={label} value={query} autoComplete="off" autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className="h-12 pl-10" />
    </div>
  );
}

export type PickedMedicine = Pick<MedicineOption, "name" | "strength" | "form"> & { medicine: string | null };

/** Finds a medicine in the hospital's list, or takes the name exactly as typed. */
export function MedicineSearch({ onPick }: { onPick: (picked: PickedMedicine) => void }) {
  const { query, setQuery, term, ready, searching, items, error } = useSearch<MedicineOption>(searchMedicines);
  return (
    <div className="grid gap-2">
      <SearchField id="medicine-search" label="Search brand or generic" query={query} onChange={setQuery} searching={searching} autoFocus />
      {error && <p role="alert" className="text-sm text-warning">{error}</p>}
      {ready && (
        <ul className="overflow-hidden rounded-xl border">
          {items.map((m) => (
            <li key={m._id} className="border-b last:border-b-0">
              <button type="button" onClick={() => onPick({ medicine: m._id, name: m.name, strength: m.strength, form: m.form })} className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left active:bg-raised lg:hover:bg-raised">
                <span className="min-w-0"><span className="block font-semibold break-words">{m.name} {m.strength}</span><span className="block text-xs text-muted-foreground">{[m.generic, m.form].filter(Boolean).join(", ")}</span></span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{m.stockUnits > 0 ? `${m.stockUnits} in stock` : "Not in stock"}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => onPick({ medicine: null, name: term, strength: "", form: "other" })} className="min-h-12 w-full cursor-pointer px-3.5 py-2 text-left text-sm text-brand active:bg-raised">Use &ldquo;{term}&rdquo; as typed</button>
          </li>
        </ul>
      )}
    </div>
  );
}
