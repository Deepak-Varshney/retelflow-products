"use client";

import { useEffect, useId, useState } from "react";
import { Search } from "lucide-react";
import { searchStock } from "@/actions/pharmacy";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { Medicine } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ScheduleBadge } from "./bits";
import { expiryText, unitText } from "./stock-math";

/**
 * Type, arrow, Enter. The box empties after a pick so the next medicine can be typed at once.
 * Enter on an empty box calls `onDone`. `query` and `onQuery` let a prescription line fill the search.
 */
export function MedicineSearch({ inputRef, query, onQuery, onPick, onDone, blockReason, placeholder = "Type a medicine or generic name" }: { inputRef: React.RefObject<HTMLInputElement | null>; query: string; onQuery: (text: string) => void; onPick: (medicine: Medicine) => void; onDone?: () => void; blockReason?: (medicine: Medicine) => string | null; placeholder?: string }) {
  const [found, setFound] = useState<{ query: string; items: Medicine[]; failed?: boolean }>({ query: "", items: [] });
  const [active, setActive] = useState(0);
  const listId = useId();
  const term = query.trim();
  const searching = term.length >= 2;
  const ready = searching && found.query === term;

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await searchStock(term).then((items) => ({ query: term, items }), () => ({ query: term, items: [], failed: true }));
      if (!current) return;
      setFound(result);
      setActive(0);
    }, 180);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term]);

  const pick = (medicine: Medicine) => {
    if (blockReason?.(medicine)) return;
    onQuery("");
    onPick(medicine);
  };

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.ctrlKey) {
      e.preventDefault();
      if (e.repeat) return;
      if (!term) onDone?.();
      else if (ready && found.items[active]) pick(found.items[active]);
    } else if (e.key === "Escape") onQuery("");
    else if (ready && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const next = Math.max(0, Math.min(found.items.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <div className="relative">
      {searching && !ready ? <Spinner className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" /> : <Search className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />}
      <Input
        ref={inputRef}
        role="combobox"
        aria-label={placeholder}
        aria-expanded={searching}
        aria-controls={listId}
        aria-activedescendant={ready && found.items[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={placeholder}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={keys}
        className="h-11 bg-card pl-10"
      />
      <ul id={listId} role="listbox" className={cn("absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-lg border bg-popover shadow-lg", !searching && "hidden")}>
        {ready && found.items.map((m, i) => {
          const blocked = blockReason?.(m) ?? null;
          return (
            <li key={m._id} id={`${listId}-${i}`} role="option" aria-selected={i === active} aria-disabled={Boolean(blocked)}>
              <button type="button" tabIndex={-1} disabled={Boolean(blocked)} onClick={() => pick(m)} onMouseMove={() => setActive(i)} className={cn("grid min-h-12 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-3.5 py-2 text-left text-sm disabled:cursor-not-allowed", i === active && "bg-accent text-accent-foreground")}>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className="font-medium">{m.name} {m.strength}</span><ScheduleBadge schedule={m.schedule} /></span>
                  <span className="block text-xs text-muted-foreground">{[m.generic, m.form, m.manufacturer].filter(Boolean).join(", ")}</span>
                </span>
                <span className="text-right text-xs tabular-nums">
                  {blocked ? <span className="font-medium text-warning">{blocked}</span> : <span className="font-medium">{unitText(m.stockUnits, m.unit)}</span>}
                  <span className="block text-muted-foreground">{[m.nearestExpiry && expiryText(m.nearestExpiry), m.rack && `Rack ${m.rack}`].filter(Boolean).join(", ")}</span>
                </span>
              </button>
            </li>
          );
        })}
        {!ready && <li className="px-3.5 py-3 text-sm text-muted-foreground">Searching</li>}
        {ready && !found.items.length && <li className="px-3.5 py-3 text-sm text-muted-foreground">{found.failed ? "Search did not work. Change a letter to try again." : `No medicine matches "${term}"`}</li>}
      </ul>
    </div>
  );
}
