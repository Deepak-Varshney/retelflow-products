"use client";

import { money } from "@/lib/format";
import type { WardBoard } from "@/lib/types";

/** Free beds only, grouped by ward. The bed id is submitted as "bed". */
export function BedPicker({ wards, defaultBed }: { wards: WardBoard["wards"]; defaultBed?: string }) {
  const open = wards.map((w) => ({ ...w, beds: w.beds.filter((b) => b.status === "free") })).filter((w) => w.active && w.beds.length);
  if (!open.length) return <p className="text-sm text-muted-foreground">No bed is free right now. Beds being cleaned can be marked as free on the bed board.</p>;
  return (
    <fieldset className="grid gap-3">
      <legend className="sr-only">Bed</legend>
      {open.map((w) => (
        <div key={w._id}>
          <p className="mb-1.5 flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{w.name}</span><span className="text-xs text-muted-foreground tabular-nums">{money(w.ratePaise)} a day</span></p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5">
            {w.beds.map((b) => (
              <label key={b._id} className="press relative grid h-11 cursor-pointer place-items-center rounded-lg border border-input px-1 text-sm hover:bg-muted has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:h-9">
                <input type="radio" name="bed" value={b._id} required defaultChecked={b._id === defaultBed} className="absolute inset-0 cursor-pointer opacity-0" />
                <span className="max-w-full truncate">{b.label}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
