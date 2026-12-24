"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, CircleAlert, EllipsisVertical, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { callNext, moveVisit } from "@/actions/queue";
import { EmptyState, PageHeader, Panel } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { date, label, time, roomLabel } from "@/lib/format";
import type { AppointmentRow, DoctorHome, QueueMove } from "@/lib/types";
import { useAct } from "./act";
import { RoundRow } from "./round-list";
import { TokenNumber } from "./token-number";
import { byUrgency, testNames } from "./util";
import { Wristband } from "./wristband";

export function DoctorDesk({ home: { queue, rounds, unseenResults, drafts } }: { home: DoctorHome }) {
  const router = useRouter();
  const { pending, act } = useAct();
  const { current, waiting, onHold, skipped, booked } = queue;
  const critical = unseenResults.filter((o) => o.hasCritical);
  const next = waiting[0];

  const call = () =>
    act(() => callNext(queue.doctor._id), (row) => void toast(`Calling ${row.tokenLabel ?? row.patient.name}`)).then((r) => {
      if (r && !r.success) {
        toast.error(r.message);
        router.refresh();
      }
    });
  const move = (visit: AppointmentRow, to: QueueMove, said: string) =>
    act(() => moveVisit(visit._id, to), () => void toast(said)).then((r) => {
      if (r && !r.success) {
        toast.error(r.message);
        router.refresh();
      }
    });

  const main = (className: string) =>
    current ? (
      <Button size="lg" className={className} nativeButton={false} render={<Link href={`/doctor/consult/${current._id}`} />}>Open consultation</Button>
    ) : (
      <Button size="lg" className={className} disabled={pending || !next} onClick={call}><Megaphone />{pending ? "Calling" : next ? `Call next, ${next.tokenLabel ?? next.patient.name}` : "No one is waiting"}</Button>
    );

  return (
    <>
      <PageHeader title="My queue" description={`${waiting.length} waiting, ${queue.doneCount} done${queue.doctor.room ? `, ${roomLabel(queue.doctor.room)}` : ""}`} />

      {critical.length > 0 && (
        <Link href="/doctor/results" className="press mb-4 flex items-center gap-3 rounded-xl bg-destructive px-4 py-3 text-on-danger">
          <CircleAlert className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 leading-snug"><span className="block font-bold">{critical.length === 1 ? "Critical result" : `${critical.length} critical results`}</span><span className="block text-sm">{critical.map((o) => `${o.patient.name}, ${testNames(o)}`).join("; ")}</span></span>
          <ChevronRight className="size-5 shrink-0" />
        </Link>
      )}

      <div className="grid gap-5 pb-20 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-5">
          <section className="overflow-hidden rounded-2xl bg-strap text-on-strap">
            <div className="flex items-end justify-between gap-4 px-5 pt-4 pb-4">
              <div className="min-w-0">
                <p className="text-sm text-on-strap-muted">{current ? "In your room" : "Next"}</p>
                <TokenNumber value={(current ?? next)?.tokenLabel ?? "None"} className="text-[3.5rem] leading-[1.05] lg:text-[4.5rem]" />
              </div>
              {current?.startedAt && <p className="pb-2 text-right text-sm text-on-strap-muted">since {time(current.startedAt)}</p>}
            </div>
            {(current ?? next) && (
              <div className="bg-strap-deep p-3">
                <Wristband patient={(current ?? next)!.patient} meta={(current ?? next)!.reason || undefined} />
                <div className="mt-3 flex gap-2">
                  {current && <Button variant="secondary" size="lg" className="h-12 px-4" disabled={pending} onClick={() => move(current, "hold", "On hold for tests")}>Hold for tests</Button>}
                  {main("hidden h-12 flex-1 bg-white text-base text-[#0f5e78] hover:bg-white/90 lg:flex")}
                </div>
              </div>
            )}
          </section>

          <Panel title={`Waiting, ${waiting.length}`} flush>
            {!waiting.length && <EmptyState title="No one is waiting" text={booked.length ? `${booked.length} more booked for today.` : undefined} />}
            <ul className="divide-y">
              {waiting.map((v) => (
                <QueueRow key={v._id} visit={v} disabled={pending} actions={[...(current ? [] : [{ label: "Call now, out of turn", run: () => move(v, "call", `Calling ${v.tokenLabel}`) }]), { label: "Skip, did not answer", run: () => move(v, "skip", `${v.tokenLabel} skipped`) }]} />
              ))}
            </ul>
          </Panel>

          {onHold.length > 0 && (
            <Panel title={`On hold, ${onHold.length}`} flush>
              <ul className="divide-y">{onHold.map((v) => <QueueRow key={v._id} visit={v} note={v.hasPendingLab ? "Tests pending" : "Back from tests"} button={<Button variant="outline" size="lg" disabled={pending} onClick={() => move(v, "resume", `${v.tokenLabel} is back in the queue`)}>Back in queue</Button>} />)}</ul>
            </Panel>
          )}
          {skipped.length > 0 && (
            <Panel title={`Skipped, ${skipped.length}`} flush>
              <ul className="divide-y">{skipped.map((v) => <QueueRow key={v._id} visit={v} button={<Button variant="outline" size="lg" disabled={pending} onClick={() => move(v, "recall", `${v.tokenLabel} is back in the queue`)}>Recall</Button>} />)}</ul>
            </Panel>
          )}
          {booked.length > 0 && (
            <details className="rounded-xl border bg-card">
              <summary className="min-h-12 cursor-pointer px-4 py-3 font-medium">Booked, not here yet, {booked.length}</summary>
              <ul className="divide-y border-t">{booked.map((v) => <li key={v._id} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 break-words">{v.patient.name}</span><span className="shrink-0 text-muted-foreground tabular-nums">{v.slot ?? "Walk-in"}</span></li>)}</ul>
            </details>
          )}
        </div>

        <aside className="min-w-0 space-y-5">
          {drafts.length > 0 && (
            <Panel title={`Not signed, ${drafts.length}`} flush>
              <ul className="divide-y">
                {drafts.map((d) => <li key={d.appointment}><Link href={`/doctor/consult/${d.appointment}`} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-raised lg:hover:bg-raised"><span className="min-w-0 flex-1"><span className="block font-medium break-words">{d.patient.name}</span><span className="block text-xs text-muted-foreground">{d.patient.uhid}, visit on {date(d.date)}</span></span><ChevronRight className="size-4 text-muted-foreground" /></Link></li>)}
              </ul>
            </Panel>
          )}
          <Panel title={`Results to see, ${unseenResults.length}`} action={unseenResults.length > 0 && <Button variant="ghost" size="lg" nativeButton={false} render={<Link href="/doctor/results" />}>Open all</Button>} flush>
            {!unseenResults.length && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">You have seen every result.</p>}
            <ul className="divide-y">
              {[...unseenResults].sort(byUrgency).slice(0, 5).map((o) => (
                <li key={o._id}><Link href="/doctor/results" className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-raised lg:hover:bg-raised"><span className="min-w-0 flex-1"><span className="block font-medium break-words">{o.patient.name}</span><span className="block text-xs text-muted-foreground">{testNames(o)}</span></span>{o.hasCritical ? <StatusBadge status="critical_high">Critical</StatusBadge> : o.hasAbnormal && <StatusBadge status="high">Out of range</StatusBadge>}</Link></li>
              ))}
            </ul>
          </Panel>
          <Panel title={`Inpatients, ${rounds.length}`} action={rounds.length > 0 && <Button variant="ghost" size="lg" nativeButton={false} render={<Link href="/doctor/rounds" />}>Rounds</Button>} flush>
            {!rounds.length && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">No one is admitted under you.</p>}
            <ul className="divide-y">{rounds.slice(0, 6).map((c) => <li key={c.admission._id}><RoundRow card={c} /></li>)}</ul>
          </Panel>
        </aside>
      </div>

      <div className="fixed inset-x-3 bottom-[calc(5.4rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md lg:hidden">{main("h-14 w-full rounded-xl text-base font-semibold shadow-[0_10px_24px_-10px_rgb(6_34_45/0.55)] disabled:bg-raised disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none")}</div>
    </>
  );
}

function QueueRow({ visit, note, actions, button, disabled }: { visit: AppointmentRow; note?: string; actions?: { label: string; run: () => void }[]; button?: React.ReactNode; disabled?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2 pr-2 pl-4 lg:pl-5">
      <Link href={`/doctor/consult/${visit._id}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 lg:hover:underline">
        <span className="w-16 shrink-0 font-display text-lg font-bold tabular-nums">{visit.tokenLabel}</span>
        <span className="min-w-0">
          <span className="block font-semibold break-words">{visit.patient.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>{visit.patient.age}, {label(visit.patient.sex)}</span>
            <span>{note ?? (visit.arrivedAt && `here since ${time(visit.arrivedAt)}`)}</span>
            {visit.isFollowUp && <span>Follow-up</span>}
            {visit.hasVitals && <span>Vitals taken</span>}
          </span>
        </span>
      </Link>
      {visit.priority !== "normal" && <StatusBadge status={visit.priority} />}
      {button}
      {actions && actions.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" disabled={disabled} aria-label={`More for ${visit.patient.name}`} />}><EllipsisVertical /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {actions.map((a) => <DropdownMenuItem key={a.label} onClick={a.run} className="min-h-11">{a.label}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
