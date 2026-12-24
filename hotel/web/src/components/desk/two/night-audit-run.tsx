"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, MoonStar } from "lucide-react";
import { toast } from "sonner";
import { runNightAudit } from "@/actions/audit";
import { RoomTag } from "@/components/hotel/room-tag";
import { LiveRefresh, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { date, money, shortDate, weekdayDate } from "@/lib/format";
import { LABELS, type NightAuditPreview, type StayRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PhoneBar } from "./controls";
import { guard, percent } from "./helpers";

type Choice = "keep" | "no_show";

export function NightAuditRun({ preview: p, canRun }: { preview: NightAuditPreview; canRun: boolean }) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const undecided = p.pendingArrivals.filter((s) => !choices[s._id]).length;
  const blockers = p.overdueDepartures.length + p.openOrders.length;
  const noShows = p.pendingArrivals.filter((s) => choices[s._id] === "no_show");
  const keep = p.pendingArrivals.filter((s) => choices[s._id] === "keep");
  const stop = !canRun ? "Your role can read the audit but not run it." : p.running ? "The audit is running now." : p.tooEarly ? `Night audit for ${date(p.businessDate)} can run after 10 pm.` : undecided ? `Decide ${undecided} ${undecided === 1 ? "arrival" : "arrivals"} in step 1.` : blockers ? `Settle ${blockers} ${blockers === 1 ? "item" : "items"} in step 2.` : "";

  const run = () =>
    start(async () => {
      setError("");
      const result = await guard(() => runNightAudit({ businessDate: p.businessDate, noShows: noShows.map((s) => s._id), keep: keep.map((s) => s._id) }));
      if (!result.success) return setError(result.message ?? "The audit did not finish. Run it again. Nights already added are not added twice.");
      setChoices({});
      setOpen(false);
      toast.success(`${date(p.businessDate)} is closed. The business day is now ${date(p.nextDate)}.`);
    });

  const button = (
    <ResponsiveDialog trigger={<Button size="lg" className="w-full lg:h-11 lg:w-auto lg:px-6" disabled={Boolean(stop)}><MoonStar />Close {shortDate(p.businessDate)}</Button>} title={`Close ${date(p.businessDate)}?`} description="A closed day cannot be opened again." open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <div className="px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <ul className="grid gap-2 rounded-lg bg-muted p-4 text-sm">
          <li>{p.toPost.length} room {p.toPost.length === 1 ? "night" : "nights"} added to bills, {money(p.toPostPaise)}</li>
          <li>{noShows.length ? `${noShows.length} marked no-show, with the fee of their rate plan` : "No no-shows"}</li>
          <li>{keep.length ? `${keep.length} late ${keep.length === 1 ? "arrival" : "arrivals"} kept` : "No late arrivals"}</li>
          <li>Occupied rooms go on tomorrow&apos;s cleaning list</li>
        </ul>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <div className="mt-4 flex gap-2 sm:justify-end"><Button variant="outline" size="lg" className="flex-1 sm:flex-none" onClick={() => setOpen(false)}>Not yet</Button><Button size="lg" className="flex-1 sm:flex-none" disabled={pending} onClick={run}>{pending ? "Closing the day" : "Close the day"}</Button></div>
      </div>
    </ResponsiveDialog>
  );

  const s = p.snapshot;
  return (
    <div className="grid gap-3 pb-20 lg:pb-0">
      {p.running && <LiveRefresh seconds={5} />}
      <Step number={1} title="Guests who have not arrived" done={!undecided} summary={p.pendingArrivals.length ? (undecided ? `${undecided} to decide` : "All decided") : "Everyone booked for today is here"}>
        {p.pendingArrivals.length > 0 && (
          <ul className="divide-y">
            {p.pendingArrivals.map((stay) => (
              <Person key={stay._id} stay={stay} note={stay.eta ? `Expected ${stay.eta}` : `Arrival ${shortDate(stay.checkIn)}`}>
                <div role="radiogroup" aria-label={`Decision for ${stay.guest.name}`} className="grid w-full grid-cols-2 gap-1.5 sm:w-auto">
                  {([["keep", "Coming late"], ["no_show", "No-show"]] as const).map(([value, text]) => (
                    <button key={value} type="button" role="radio" aria-checked={choices[stay._id] === value} disabled={!canRun} onClick={() => setChoices((now) => ({ ...now, [stay._id]: value }))} className={cn("press h-11 cursor-pointer rounded-lg border px-3.5 text-sm disabled:cursor-default disabled:opacity-60 lg:h-9", choices[stay._id] === value && (value === "keep" ? "border-primary bg-brand-soft font-medium text-brand" : "border-destructive bg-destructive/12 font-medium text-destructive"))}>{text}</button>
                  ))}
                </div>
              </Person>
            ))}
          </ul>
        )}
      </Step>

      <Step number={2} title="Departures and orders still open" done={!blockers} summary={blockers ? `${blockers} to settle` : "Nothing open"}>
        {blockers > 0 && (
          <ul className="divide-y">
            {p.overdueDepartures.map((stay) => (
              <Person key={stay._id} stay={stay} note={`Was leaving ${shortDate(stay.checkOut)}`}>
                <div className="flex w-full gap-1.5 sm:w-auto">
                  <Button variant="outline" className="flex-1" nativeButton={false} render={<Link href={`/stays/${stay._id}`} />}>Extend</Button>
                  <Button className="flex-1" nativeButton={false} render={<Link href={`/stays/${stay._id}/check-out`} />}>Check out</Button>
                </div>
              </Person>
            ))}
            {p.openOrders.map((o) => (
              <li key={o._id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1"><span className="block font-medium">Order {o.number}, room {o.roomNumber}</span><span className="text-xs text-muted-foreground">{LABELS[o.status]}, {money(o.subtotalPaise)} before tax</span></span>
                <Button variant="outline" nativeButton={false} render={<Link href="/kitchen" />}>Open in kitchen</Button>
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step number={3} title="Check the day and close it" done={false} summary={`${p.toPost.length} room ${p.toPost.length === 1 ? "night" : "nights"} to add, ${money(p.toPostPaise)}`}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 py-2 text-sm sm:grid-cols-4">
          <Fact name="Rooms sold" value={`${s.sold} of ${s.available}`} hint={percent(s.occupancyBps)} />
          <Fact name="Average room rate" value={money(s.adrPaise)} />
          <Fact name="Room income" value={money(s.roomRevenuePaise)} />
          <Fact name="Food and other" value={money(s.mealRevenuePaise + s.foodRevenuePaise + s.otherRevenuePaise)} />
          <Fact name="Tax" value={money(s.taxPaise)} />
          <Fact name="Collected" value={money(s.collectedPaise)} hint={s.refundedPaise ? `${money(s.refundedPaise)} returned` : undefined} />
          <Fact name="Arrived / left" value={`${s.arrivals} / ${s.departures}`} />
          <Fact name="Cancelled" value={String(s.cancellations)} />
        </dl>
        {p.toPost.length > 0 && (
          <details className="border-t py-1 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand">Room nights to add</summary>
            <ul className="grid gap-x-8 pb-2 md:grid-cols-2">{p.toPost.map((n) => <li key={n.stay} className="flex justify-between gap-3 border-b py-2"><span className="min-w-0 truncate"><span className="font-medium">{n.roomNumber}</span> {n.guestName}</span><span className="tabular-nums">{money(n.totalPaise)}</span></li>)}</ul>
          </details>
        )}
        <div className="hidden items-center justify-end gap-4 border-t pt-4 lg:flex">{stop && <p className="text-sm text-muted-foreground">{stop}</p>}{canRun && button}</div>
        {!canRun && <p className="text-sm text-muted-foreground lg:hidden">{stop}</p>}
      </Step>
      {canRun && <PhoneBar className="flex-col items-stretch gap-1.5">{stop && <p className="px-1 text-center text-xs text-muted-foreground">{stop}</p>}{button}</PhoneBar>}
      <span className="sr-only">Business day {weekdayDate(p.businessDate)}</span>
    </div>
  );
}

function Step({ number, title, summary, done, children }: { number: number; title: string; summary: string; done: boolean; children?: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 lg:px-5">
      <div className="flex items-center gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full font-semibold transition-colors", done ? "bg-ready/15 text-ready" : "bg-primary text-primary-foreground")}>{done ? <Check className="size-5" aria-label="Done" /> : number}</span>
        <div className="min-w-0"><h2 className="text-base leading-tight font-semibold">{title}</h2><p className={cn("text-sm", done ? "text-ready" : "text-muted-foreground")}>{summary}</p></div>
      </div>
      {children && <div className="mt-3 lg:pl-12">{children}</div>}
    </section>
  );
}

function Person({ stay, note, children }: { stay: StayRow; note: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <RoomTag number={stay.room.number} state={stay.room.state} size="sm" />
      <Link href={`/stays/${stay._id}`} className="min-w-0 flex-1 text-sm hover:underline"><span className="block truncate font-medium">{stay.guest.name}</span><span className="block truncate text-xs text-muted-foreground">{note}{stay.guest.phone && `, ${stay.guest.phone}`}</span></Link>
      {children}
    </li>
  );
}

function Fact({ name, value, hint }: { name: string; value: string; hint?: string }) {
  return <div><dt className="text-xs text-muted-foreground">{name}</dt><dd className="mt-0.5 text-lg leading-tight font-semibold">{value}</dd>{hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}</div>;
}
