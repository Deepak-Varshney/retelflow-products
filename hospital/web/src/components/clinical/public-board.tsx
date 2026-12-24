"use client";

import { BrandMark } from "@/components/brand";
import { time, roomLabel } from "@/lib/format";
import type { PublicDisplay } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLiveJson } from "./live-json";
import { TokenNumber } from "./token-number";

/** The waiting-room television. Sizes follow the screen height, so 720p and 4K look the same. */
export function PublicBoard({ code, first }: { code: string; first: PublicDisplay }) {
  const { data, stale, ended } = useLiveJson(`/display/${encodeURIComponent(code)}/status`, first, 10);
  const count = data.doctors.length;
  return (
    <main className="flex min-h-dvh flex-col gap-[2vmin] bg-background p-[2.5vmin] lg:h-dvh lg:overflow-hidden">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-[1.5vmin]"><BrandMark className="size-[max(2.25rem,6vmin)]" /><h1 className="truncate text-[max(1.25rem,4vmin)] font-bold">{data.hospitalName}</h1></div>
        <p className={cn("shrink-0 font-display text-[max(1rem,3.4vmin)] font-bold tabular-nums", stale && "text-warning")}>{ended || (stale ? `Not updating since ${time(data.updatedAt)}` : time(data.updatedAt))}</p>
      </header>
      {!count && <p className="m-auto text-center font-display text-[max(1.5rem,5vmin)] font-bold">No doctor is seeing patients right now</p>}
      <ul className={cn("grid min-h-0 flex-1 auto-rows-fr gap-[2vmin]", count > 1 && "lg:grid-cols-2", count > 4 && "lg:grid-cols-3", count > 9 && "lg:grid-cols-4")}>
        {data.doctors.map((d, i) => (
          <li key={`${d.name}${i}`} className="flex min-h-0 flex-col overflow-hidden rounded-[2.5vmin] bg-strap text-on-strap">
            <div className="flex items-baseline justify-between gap-4 px-[2.5vmin] pt-[2vmin] text-[max(1rem,2.8vmin)]"><span className="min-w-0 truncate font-semibold">{d.name}</span>{d.room && <span className="shrink-0 text-on-strap-muted">{roomLabel(d.room)}</span>}</div>
            <div className="grid min-h-0 flex-1 content-center px-[2.5vmin] py-[1vmin]"><TokenNumber value={d.nowServing ?? "Please wait"} className={d.nowServing ? "text-[max(3.5rem,14vmin)] leading-none" : "text-[max(1.75rem,6vmin)] leading-tight"} /></div>
            <p className="bg-strap-deep px-[2.5vmin] py-[1.6vmin] text-[max(1rem,3vmin)]"><span className="text-on-strap-muted">{d.next.length ? "Next " : "No one waiting"}</span><span className="font-display font-bold tabular-nums">{d.next.slice(0, count > 4 ? 3 : 5).join("   ")}</span></p>
          </li>
        ))}
      </ul>
    </main>
  );
}
