"use client";

import { useState, useTransition } from "react";
import { Coffee, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { savePeriods } from "@/actions/desk-setup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Period } from "@/lib/types";
import { cn } from "@/lib/utils";

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Period numbers stay fixed once given, because the timetable points at them. */
export function PeriodEditor({ periods, editable }: { periods: Period[]; editable: boolean }) {
  const [rows, setRows] = useState(() => [...periods].sort((a, b) => a.start.localeCompare(b.start)));
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const update = (next: Period[]) => { setRows(next); setChanged(true); setError(""); };
  const change = (no: number, part: Partial<Period>) => update(rows.map((p) => (p.no === no ? { ...p, ...part } : p)));

  const add = (isBreak: boolean) => {
    const from = rows.length ? Math.max(...rows.map((p) => minutes(p.end) || 0)) : 480;
    const lesson = rows.filter((p) => !p.isBreak).at(-1);
    const length = isBreak ? 20 : lesson ? minutes(lesson.end) - minutes(lesson.start) || 40 : 40;
    const top = Math.max(0, ...rows.map((p) => p.no));
    const no = top < 30 ? top + 1 : Array.from({ length: 30 }, (_, i) => i + 1).find((n) => !rows.some((p) => p.no === n));
    if (!no) return setError("There is no room for more periods.");
    if (from + length >= 1440) return setError("The day is already full.");
    update([...rows, { no, name: isBreak ? "Break" : `Period ${rows.filter((p) => !p.isBreak).length + 1}`, start: clock(from), end: clock(from + length), isBreak }]);
  };
  const save = () => {
    const sorted = [...rows].sort((a, b) => a.start.localeCompare(b.start));
    const wrong = sorted.find((p, i) => !p.name.trim() || !p.start || p.end <= p.start || (i > 0 && p.start < sorted[i - 1].end));
    if (wrong) return setError(`Check ${wrong.name || "the empty name"}: it needs a name, and must start after the one before ends.`);
    setRows(sorted);
    start(async () => {
      const result = await savePeriods(sorted);
      if (!result.success) return setError(result.message ?? "Could not save. Try again.");
      toast.success("Bell times saved");
      setChanged(false);
    });
  };

  return (
    <div>
      <ul className="divide-y divide-(--rule)">
        {rows.map((p) => (
          <li key={p.no} className={cn("grid grid-cols-[1fr_1fr_2.75rem] items-center gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_2.75rem]", p.isBreak && "bg-muted/40 sm:px-2")}>
            <Input aria-label="Name" value={p.name} maxLength={40} disabled={!editable || pending} onChange={(e) => change(p.no, { name: e.target.value })} className="col-span-3 h-9 sm:col-span-1" />
            <Input type="time" aria-label={`${p.name} starts`} value={p.start} disabled={!editable || pending} onChange={(e) => change(p.no, { start: e.target.value })} className="h-9" />
            <Input type="time" aria-label={`${p.name} ends`} value={p.end} disabled={!editable || pending} onChange={(e) => change(p.no, { end: e.target.value })} className="h-9" />
            {editable && <Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} disabled={pending} onClick={() => update(rows.filter((x) => x.no !== p.no))}><Trash2 /></Button>}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {editable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="lg" disabled={pending} onClick={() => add(false)}><Plus />Add period</Button>
          <Button variant="outline" size="lg" disabled={pending} onClick={() => add(true)}><Coffee />Add break</Button>
          <Button size="lg" disabled={pending || !changed} onClick={save} className="min-w-24 sm:ml-auto">{pending ? "Saving" : "Save bell times"}</Button>
        </div>
      )}
    </div>
  );
}
