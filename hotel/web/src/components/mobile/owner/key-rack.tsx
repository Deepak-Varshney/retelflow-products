import { weekdayDate } from "@/lib/format";
import type { OwnerHome } from "@/lib/types";
import { cn } from "@/lib/utils";

const MOST = 80;

/** One key per room to sell. Sold rooms are brass, free rooms are empty hooks. */
export function KeyRack({ sold, available, className }: { sold: number; available: number; className?: string }) {
  if (!available) return <p className={cn("text-sm text-muted-foreground", className)}>No rooms are open for sale today.</p>;
  const keys = Math.min(available, MOST);
  const filled = Math.round((Math.min(sold, available) / available) * keys);
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-1.5" aria-hidden>
        {Array.from({ length: keys }, (_, i) =>
          i < filled ? (
            <span key={i} className="key-hang brass relative h-8 w-[1.4rem] rounded-t-lg rounded-b-[0.2rem] shadow-[inset_0_0_0_1px_rgb(42_26_28/0.18)]" style={{ animationDelay: `${Math.min(i * 18, 500)}ms` }}>
              <span className="absolute top-1.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-card" />
            </span>
          ) : (
            <span key={i} className="relative h-8 w-[1.4rem] rounded-t-lg rounded-b-[0.2rem] border border-dashed border-muted-foreground/40">
              <span className="absolute top-1.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-muted-foreground/40" />
            </span>
          ),
        )}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {available - sold > 0 ? `${available - sold} still free tonight` : "Full tonight"}
      </p>
    </div>
  );
}

export function NextNights({ nights }: { nights: OwnerHome["next7"] }) {
  return (
    <ol className="grid grid-cols-7 gap-1.5">
      {nights.map((n, i) => {
        const share = n.available ? Math.min(n.sold / n.available, 1) : 0;
        const [weekday, day] = weekdayDate(n.date).split(/,\s*/);
        return (
          <li key={n.date} className="flex min-w-0 flex-col items-center text-center" aria-label={`${weekdayDate(n.date)}: ${n.sold} of ${n.available} rooms sold`}>
            <span className="text-xs font-semibold tabular-nums">{Math.round(share * 100)}%</span>
            <span className="mt-1 flex h-20 w-full max-w-9 items-end overflow-hidden rounded-md bg-muted">
              <span className={cn("bar-rise w-full rounded-md", share >= 0.85 ? "bg-primary" : "bg-brass")} style={{ height: `${Math.max(share * 100, share ? 5 : 0)}%`, animationDelay: `${i * 40}ms` }} />
            </span>
            <span className="mt-1.5 text-xs leading-tight">{weekday}</span>
            <span className="text-[0.7rem] leading-tight text-muted-foreground tabular-nums">{day?.split(" ")[0]}</span>
          </li>
        );
      })}
    </ol>
  );
}
