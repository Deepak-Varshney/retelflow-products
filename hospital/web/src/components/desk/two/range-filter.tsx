"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DateFilter } from "@/components/kit";
import { addDays } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Quick ranges plus two dates, kept in the URL. `from` and `to` are the range being shown. */
export function RangeFilter({ from, to, today }: { from: string; to: string; today: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const presets = [
    { label: "Today", from: today },
    { label: "7 days", from: addDays(today, -6) },
    { label: "30 days", from: addDays(today, -29) },
    { label: "This month", from: `${today.slice(0, 8)}01` },
  ];
  const href = (start: string) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    next.set("from", start);
    next.set("to", today);
    return `${pathname}?${next}`;
  };
  const active = to === today ? presets.findIndex((p) => p.from === from) : -1;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
        {presets.map((p, i) => (
          <Link key={p.label} href={href(p.from)} replace scroll={false} aria-current={i === active ? "true" : undefined} className={cn("press flex h-10 items-center rounded-md px-2.5 text-sm whitespace-nowrap text-muted-foreground sm:px-3 lg:h-7", i === active && "bg-card font-medium text-foreground shadow-xs")}>
            {p.label}
          </Link>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <DateFilter name="from" label="From" fallback={from} />
        <span className="text-sm text-muted-foreground">to</span>
        <DateFilter name="to" label="To" fallback={to} />
      </div>
    </div>
  );
}
