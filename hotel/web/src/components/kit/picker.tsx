"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PickerOption = { value: string; label: string; hint?: string };

/** Search and pick one record. `search` is a server action. The chosen id is submitted under `name`. */
export function Picker({ name, search, placeholder = "Search by name or phone", defaultOption, onPick, required }: { name: string; search: (query: string) => Promise<PickerOption[]>; placeholder?: string; defaultOption?: PickerOption; onPick?: (option: PickerOption | null) => void; required?: boolean }) {
  const [picked, setPicked] = useState<PickerOption | null>(defaultOption ?? null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; options: PickerOption[] }>({ query: "", options: [] });
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const term = query.trim();
  const ready = term.length >= 2 && found.query === term;

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const options = await search(term).catch(() => []);
      if (!current) return;
      setFound({ query: term, options });
      setActive(0);
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, search]);

  const choose = (option: PickerOption | null) => {
    setPicked(option);
    setQuery("");
    onPick?.(option);
    if (!option) requestAnimationFrame(() => input.current?.focus());
  };

  if (picked)
    return (
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-muted/50 pl-3 lg:min-h-9">
        <input type="hidden" name={name} value={picked.value} />
        <span className="min-w-0 truncate text-sm">{picked.label}{picked.hint && <span className="ml-2 text-muted-foreground">{picked.hint}</span>}</span>
        <button type="button" onClick={() => choose(null)} aria-label="Change" className="grid size-11 shrink-0 cursor-pointer place-items-center text-muted-foreground hover:text-foreground lg:size-9"><X className="size-4" /></button>
      </div>
    );

  return (
    <div className="min-w-0">
      <Input
        id={name}
        ref={input}
        role="combobox"
        aria-expanded={ready}
        aria-controls={listId}
        aria-activedescendant={ready && found.options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        required={required}
        placeholder={placeholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (ready && found.options[active]) choose(found.options[active]);
          } else if (ready && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setActive((i) => Math.max(0, Math.min(found.options.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
          }
        }}
        className="h-9"
      />
      <ul id={listId} role="listbox" className={cn("mt-1 max-h-60 overflow-y-auto rounded-lg border bg-popover", !ready && "hidden")}>
        {found.options.map((o, i) => (
          <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
            <button type="button" tabIndex={-1} onClick={() => choose(o)} className={cn("flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 text-left text-sm hover:bg-muted", i === active && "bg-muted")}>
              <span className="truncate">{o.label}</span>
              {o.hint && <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>}
            </button>
          </li>
        ))}
        {!found.options.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nothing matches</li>}
      </ul>
    </div>
  );
}
