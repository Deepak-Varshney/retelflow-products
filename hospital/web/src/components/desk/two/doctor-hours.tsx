"use client";

import { useState, useTransition } from "react";
import { CalendarOff, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { saveLeaves, saveSchedule } from "@/actions/setup";
import { FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, weekdayDate } from "@/lib/format";
import { WEEKDAYS, type DoctorLeave, type ScheduleBlock } from "@/lib/types";
import { hours, WEEK } from "./hours";

type Block = ScheduleBlock & { id: number };

function check(blocks: Block[]) {
  for (const day of WEEK) {
    const own = blocks.filter((b) => b.day === day).sort((a, b) => a.from.localeCompare(b.from));
    for (const [i, b] of own.entries()) {
      if (!b.from || !b.to) return `${WEEKDAYS[day]}: fill both times`;
      if (b.to <= b.from) return `${WEEKDAYS[day]}: the end must be after the start`;
      if (i && own[i - 1].to > b.from) return `${WEEKDAYS[day]}: two sessions overlap`;
    }
  }
  return "";
}

export function ScheduleEditor({ doctor, schedule, slotMinutes, editable }: { doctor: string; schedule: ScheduleBlock[]; slotMinutes: number; editable: boolean }) {
  const [blocks, setBlocks] = useState<Block[]>(() => schedule.map((b, id) => ({ day: b.day, from: b.from, to: b.to, id })));
  const [saved, setSaved] = useState(blocks);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const nextId = () => Math.max(0, ...blocks.map((b) => b.id)) + 1;
  const of = (day: number) => blocks.filter((b) => b.day === day);
  const dirty = JSON.stringify(blocks) !== JSON.stringify(saved);

  const add = (day: number) => {
    const last = of(day).at(-1);
    setBlocks([...blocks, { id: nextId(), day, from: last ? "17:00" : "09:00", to: last ? "20:00" : "13:00" }]);
  };
  const set = (id: number, change: Partial<Block>) => setBlocks(blocks.map((b) => (b.id === id ? { ...b, ...change } : b)));
  const copyToWeek = (day: number) => {
    let id = nextId();
    setBlocks([1, 2, 3, 4, 5, 6].flatMap((d) => of(day).map((b) => ({ ...b, day: d, id: id++ }))).concat(day === 0 ? of(0) : blocks.filter((b) => b.day === 0)));
  };
  const save = () => {
    const problem = check(blocks);
    setError(problem);
    if (problem) return;
    start(async () => {
      const result = await saveSchedule(doctor, blocks.map(({ day, from, to }) => ({ day, from, to }))).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "Could not save. Try again.");
      setSaved(blocks);
      toast.success("Hours saved. Booked patients keep their times.");
    });
  };

  return (
    <Panel title="Weekly hours" flush>
      <ul className="divide-y border-t">
        {WEEK.map((day) => (
          <li key={day} className="grid gap-x-4 gap-y-2 px-4 py-2.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] sm:items-start lg:px-5">
            <span className="pt-1.5 text-sm font-medium">{WEEKDAYS[day]}</span>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {!of(day).length && <span className="pt-1.5 text-sm text-muted-foreground">Not in</span>}
              {of(day).map((b) => (editable ? (
                <span key={b.id} className="flex items-center gap-1.5">
                  <Input type="time" aria-label={`${WEEKDAYS[day]} from`} value={b.from} onChange={(e) => set(b.id, { from: e.target.value })} className="w-28" />
                  <span className="text-sm text-muted-foreground">to</span>
                  <Input type="time" aria-label={`${WEEKDAYS[day]} to`} value={b.to} onChange={(e) => set(b.id, { to: e.target.value })} className="w-28" />
                  <button type="button" aria-label={`Remove this ${WEEKDAYS[day]} session`} onClick={() => setBlocks(blocks.filter((x) => x.id !== b.id))} className="press grid size-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted lg:size-8"><X className="size-4" /></button>
                </span>
              ) : <span key={b.id} className="pt-1.5 text-sm tabular-nums">{hours(b)}</span>))}
            </div>
            {editable && (
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => add(day)}><Plus />Session</Button>
                {of(day).length > 0 && <Button size="sm" variant="ghost" onClick={() => copyToWeek(day)}>Copy to Mon-Sat</Button>}
              </span>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 lg:px-5">
          <p className="text-sm">{error ? <span role="alert" className="font-medium text-warning">{error}</span> : <span className="text-muted-foreground">One patient every {slotMinutes} minutes</span>}</p>
          <Button size="lg" disabled={!dirty || pending} onClick={save}>{pending ? "Saving" : "Save hours"}</Button>
        </div>
      )}
    </Panel>
  );
}

export function LeaveEditor({ doctor, leaves, today, editable }: { doctor: string; leaves: DoctorLeave[]; today: string; editable: boolean }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [toCall, setToCall] = useState(0);
  const [pending, start] = useTransition();
  const coming = leaves.filter((l) => l.date >= today);

  const send = (next: DoctorLeave[], added: string[], done: string) =>
    start(async () => {
      setError("");
      const result = await saveLeaves(doctor, next, added).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "Could not save. Try again.");
      setToCall(result.toCall ?? 0);
      setFrom("");
      setTo("");
      setReason("");
      toast.success(done);
    });

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const last = to || from;
    if (last < from) return setError("The last day is before the first day");
    const days: string[] = [];
    for (let day = from; day <= last && days.length <= 90; day = addDays(day, 1)) days.push(day);
    if (days.length > 90) return setError("Add up to 90 days at a time");
    const fresh = days.filter((day) => !leaves.some((l) => l.date === day));
    if (!fresh.length) return setError("These days are already leave");
    send([...leaves, ...fresh.map((date) => ({ date, reason: reason.trim() }))], fresh, fresh.length === 1 ? "Leave added" : `${fresh.length} days of leave added`);
  };

  return (
    <Panel title="Leave">
      {toCall > 0 && <p role="status" className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm font-medium">{toCall} booked {toCall === 1 ? "patient needs" : "patients need"} a call. They stay booked until reception moves them.</p>}
      {!coming.length ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarOff className="size-4" />No leave planned</p> : (
        <ul className="divide-y rounded-lg border">
          {coming.map((l) => (
            <li key={l.date} className="flex min-h-11 items-center justify-between gap-3 pl-3 text-sm">
              <span className="min-w-0"><span className="font-medium">{weekdayDate(l.date)}</span>{l.reason && <span className="ml-2 text-muted-foreground">{l.reason}</span>}</span>
              {editable && <button type="button" disabled={pending} aria-label={`Remove leave on ${weekdayDate(l.date)}`} onClick={() => send(leaves.filter((x) => x.date !== l.date), [], "Leave removed")} className="grid size-11 cursor-pointer place-items-center text-muted-foreground hover:text-foreground disabled:opacity-50"><X className="size-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={add} className="mt-4 grid grid-cols-2 gap-3">
          <FormField label="First day" name="leave-from"><Input id="leave-from" type="date" min={today} required value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" /></FormField>
          <FormField label="Last day" name="leave-to"><Input id="leave-to" type="date" min={from || today} value={to} onChange={(e) => setTo(e.target.value)} className="h-9" /></FormField>
          <FormField label="Reason" name="leave-reason" className="col-span-2"><Input id="leave-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className="h-9" /></FormField>
          {error && <p role="alert" className="col-span-2 text-sm font-medium text-warning">{error}</p>}
          <Button type="submit" size="lg" variant="outline" disabled={pending} className="col-span-2 sm:justify-self-start">{pending ? "Saving" : "Add leave"}</Button>
        </form>
      )}
    </Panel>
  );
}
