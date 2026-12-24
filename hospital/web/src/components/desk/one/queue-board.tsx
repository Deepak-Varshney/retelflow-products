"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Ellipsis } from "lucide-react";
import { toast } from "sonner";
import { changeAppointment, moveAppointment } from "@/actions/appointments";
import { EmptyState, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Result } from "@/lib/base-types";
import { time, roomLabel } from "@/lib/format";
import type { AppointmentPriority, AppointmentRow, AppointmentStatus, DoctorQueue, QueueMove } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DeskDialog, ReasonField } from "./controls";
import { settled } from "./keyed";
import { printPath, printTokenNow } from "./print-path";
import { clock, patientMeta } from "./text";

export type QueueCan = { update: boolean; bill: boolean };

const MOVES: Partial<Record<AppointmentStatus, { move: QueueMove; label: string; done: string }[]>> = {
  waiting: [{ move: "call", label: "Call in now", done: "called in" }, { move: "skip", label: "Did not answer, skip", done: "skipped" }],
  on_hold: [{ move: "resume", label: "Back in the queue", done: "back in the queue" }],
  skipped: [{ move: "recall", label: "Back in the queue", done: "back in the queue" }, { move: "no_show", label: "Mark as no show", done: "marked as no show" }],
  booked: [{ move: "no_show", label: "Mark as no show", done: "marked as no show" }],
};
const CANCELLABLE: AppointmentStatus[] = ["booked", "waiting", "skipped", "on_hold"];
const PRIORITY: { value: AppointmentPriority; label: string }[] = [{ value: "normal", label: "Set as normal" }, { value: "senior", label: "Set as senior" }, { value: "emergency", label: "Set as emergency" }];

/** What reception can do with one visit. Used by the queue and the appointment list. */
export function VisitActions({ visit, today, can, onMoveSlot }: { visit: AppointmentRow; today: string; can: QueueCan; onMoveSlot?: () => void }) {
  const [pending, start] = useTransition();
  const [cancelling, setCancelling] = useState(false);
  const name = visit.patient.name;

  const run = (action: () => Promise<Result<AppointmentRow>>, done: string, after?: (row: AppointmentRow) => void) =>
    start(async () => {
      const result = await settled(action());
      if (!result.success) return void toast.error(result.message ?? "That did not work. Try again.");
      toast.success(done);
      if (result.data) after?.(result.data);
    });
  const checkIn = () =>
    run(() => moveAppointment(visit._id, "check_in"), `${name} is checked in`, (row) => printTokenNow(row._id));
  const item = "min-h-11 px-3 lg:min-h-8 lg:px-2";
  const open = visit.status !== "cancelled" && visit.status !== "no_show" && visit.status !== "done";

  return (
    <div className="flex shrink-0 items-center gap-1">
      {can.update && visit.status === "booked" && visit.date === today && <Button size="sm" disabled={pending} onClick={checkIn}>Check in</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" disabled={pending} aria-label={`More for ${name}`} />}><Ellipsis /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {can.update && (MOVES[visit.status] ?? []).filter((m) => m.move !== "no_show" || visit.date <= today).map((m) => <DropdownMenuItem key={m.move} className={item} onClick={() => run(() => moveAppointment(visit._id, m.move), `${name} is ${m.done}`)}>{m.label}</DropdownMenuItem>)}
          {can.update && visit.status === "booked" && onMoveSlot && <DropdownMenuItem className={item} onClick={onMoveSlot}>Move to another time</DropdownMenuItem>}
          {can.update && (visit.status === "waiting" || visit.status === "booked") && PRIORITY.filter((p) => p.value !== visit.priority).map((p) => <DropdownMenuItem key={p.value} className={item} onClick={() => run(() => changeAppointment(visit._id, { priority: p.value }), "Priority changed")}>{p.label}</DropdownMenuItem>)}
          {can.update && open && <DropdownMenuSeparator />}
          <DropdownMenuItem className={item} render={<Link href={`/patients/${visit.patient._id}`} />}>Open patient</DropdownMenuItem>
          {can.bill && !visit.feePaid && visit.tokenNo !== null && visit.feePaise > 0 && <DropdownMenuItem className={item} render={<Link href={`/billing/new?patient=${visit.patient._id}`} />}>Take payment</DropdownMenuItem>}
          {visit.tokenNo !== null && <DropdownMenuItem className={item} onClick={() => printPath(`/print/token/${visit._id}`)}>Print token</DropdownMenuItem>}
          {can.update && CANCELLABLE.includes(visit.status) && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" className={item} onClick={() => setCancelling(true)}>Cancel visit</DropdownMenuItem></>}
        </DropdownMenuContent>
      </DropdownMenu>
      <DeskDialog open={cancelling} onOpenChange={setCancelling} title={`Cancel the visit of ${name}?`} description="An unpaid consultation fee for this visit is cancelled too." action={(form) => moveAppointment(visit._id, "cancel", String(form.get("reason")))} submitLabel="Cancel visit" successMessage="Visit cancelled" destructive>
        <ReasonField placeholder="For example, patient called to cancel" />
      </DeskDialog>
    </div>
  );
}

function QueueRow({ visit, today, can }: { visit: AppointmentRow; today: string; can: QueueCan }) {
  const when = visit.status === "booked" ? null : visit.arrivedAt ? `since ${time(visit.arrivedAt)}` : null;
  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4">
      <span className="w-16 shrink-0 font-display text-sm font-semibold tabular-nums">{visit.tokenLabel ?? (visit.slot ? clock(visit.slot) : "-")}</span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{visit.patient.name}</span>
          {visit.priority !== "normal" && <StatusBadge status={visit.priority} tone={visit.priority === "emergency" ? "warning" : "info"} className="h-5 px-1.5" />}
        </p>
        <p className="truncate text-xs text-muted-foreground">{[patientMeta(visit.patient), when, visit.tokenNo !== null && visit.feePaise > 0 && !visit.feePaid && "fee due"].filter(Boolean).join(", ")}</p>
      </div>
      <VisitActions visit={visit} today={today} can={can} />
    </li>
  );
}

function Group({ title, rows, today, can }: { title: string; rows: AppointmentRow[]; today: string; can: QueueCan }) {
  if (!rows.length) return null;
  return (
    <div>
      <h4 className="bg-muted/60 px-4 py-1.5 text-xs font-normal tracking-normal text-muted-foreground">{title}, {rows.length}</h4>
      <ul className="divide-y">{rows.map((v) => <QueueRow key={v._id} visit={v} today={today} can={can} />)}</ul>
    </div>
  );
}

const total = (q: DoctorQueue) => q.waiting.length + q.onHold.length + q.skipped.length + q.booked.length;

/** Every doctor side by side on a laptop, one at a time on a phone. */
export function QueueBoardView({ queues, today, can }: { queues: DoctorQueue[]; today: string; can: QueueCan }) {
  const [picked, setPicked] = useState<string>();
  const busy = [...queues].sort((a, b) => Number(total(b) > 0 || b.current !== null) - Number(total(a) > 0 || a.current !== null));
  const shown = busy.some((q) => q.doctor._id === picked) ? picked : busy[0]?.doctor._id;
  if (!queues.length) return <div className="rounded-xl border bg-card"><EmptyState title="No doctors in the queue today" text="Queues show here once a doctor is set up and a visit is booked." /></div>;

  return (
    <div>
      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 lg:hidden" role="group" aria-label="Doctor">
        {busy.map((q) => (
          <button key={q.doctor._id} type="button" aria-pressed={q.doctor._id === shown} onClick={() => setPicked(q.doctor._id)} className={cn("press flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3.5 text-sm", q.doctor._id === shown && "border-primary bg-brand-soft font-medium text-brand")}>
            {q.doctor.name}
            <span className="tabular-nums">{q.waiting.length}</span>
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {busy.map((q) => (
          <section key={q.doctor._id} aria-label={q.doctor.name} className={cn("min-w-0 overflow-hidden rounded-xl border bg-card", q.doctor._id !== shown && "hidden lg:block")}>
            <header className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <h3 className="truncate text-[0.95rem] font-semibold">{q.doctor.name}</h3>
                <p className="truncate text-xs text-muted-foreground">{[q.doctor.room && roomLabel(q.doctor.room), `${q.waiting.length} waiting`, `${q.doneCount} seen`].filter(Boolean).join(", ")}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-muted-foreground">{q.current ? "Now seeing" : "Room is free"}</p>
                {q.current && <p key={q.current._id} className="animate-in font-display text-xl leading-tight font-semibold text-brand tabular-nums duration-300 fade-in-0 slide-in-from-bottom-2">{q.current.tokenLabel}</p>}
              </div>
            </header>
            <div className="border-t lg:max-h-[26rem] lg:overflow-y-auto">
              <Group title="Waiting" rows={q.waiting} today={today} can={can} />
              <Group title="Sent for tests" rows={q.onHold} today={today} can={can} />
              <Group title="Did not answer" rows={q.skipped} today={today} can={can} />
              <Group title="Booked, not here yet" rows={q.booked} today={today} can={can} />
              {!total(q) && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No one is waiting.</p>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
