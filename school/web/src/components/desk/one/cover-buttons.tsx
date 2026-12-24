"use client";

import { useOptimistic, useTransition } from "react";
import { ChevronDown, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { setCover } from "@/actions/desk-timetable";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CoverNeed, StaffRef } from "@/lib/types";

const load = (s: CoverNeed["suggestions"][number]) => `${s.sameSubject ? "same subject, " : ""}${s.lessonsToday} ${s.lessonsToday === 1 ? "lesson" : "lessons"} today`;

export function CoverButtons({ need, editable }: { need: CoverNeed; editable: boolean }) {
  const [cover, show] = useOptimistic<StaffRef | null, StaffRef | null>(need.substitution?.substitute ?? null, (_, next) => next);
  const [pending, start] = useTransition();
  const set = (person: StaffRef | null) => start(async () => {
    show(person);
    const result = await setCover({ date: need.date, section: need.section._id, period: need.period }, person?._id ?? null);
    if (!result.success) toast.error(result.message ?? "Could not save. Try again.");
    else if (person) toast.success(`${person.name} is told about this lesson`);
  });
  const [best, ...rest] = need.suggestions.filter((s) => s._id !== cover?._id);

  if (cover)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success"><UserCheck className="size-4" />{cover.name}</span>
        {editable && <Button variant="ghost" size="sm" disabled={pending} onClick={() => set(null)}>Change</Button>}
      </div>
    );
  if (!editable) return <span className="text-sm text-warning">No teacher yet</span>;
  if (!best) return <span className="text-sm text-warning">Nobody is free in this period</span>;
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending} onClick={() => set(best)} className="h-auto min-h-9 py-1.5"><span className="text-left leading-tight">{best.name}<span className="block text-xs font-normal opacity-85">{load(best)}</span></span></Button>
      {rest.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" disabled={pending} className="h-auto min-h-9">Others<ChevronDown /></Button>} />
          <DropdownMenuContent align="end" className="w-64">
            {rest.map((s) => <DropdownMenuItem key={s._id} onClick={() => set(s)} className="min-h-11 cursor-pointer px-2.5 lg:min-h-9"><span className="flex-1">{s.name}<span className="block text-xs text-muted-foreground">{load(s)}</span></span></DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
