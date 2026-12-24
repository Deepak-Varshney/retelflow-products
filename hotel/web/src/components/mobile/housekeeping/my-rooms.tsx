"use client";

import { useOptimistic, useState, useTransition } from "react";
import { BrushCleaning, Check, CircleCheckBig, DoorClosed, Ellipsis, Wrench } from "lucide-react";
import { toast } from "sonner";
import { restoreRoomState, setRoomState, skipRoom } from "@/actions/housekeeping";
import { RoomTag } from "@/components/hotel/room-tag";
import { EmptyState, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/base-types";
import { weekdayDate } from "@/lib/format";
import { LABELS, type HkMine, type HkRoom, type HkState, type SkipReason } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ReportProblem } from "../report-problem";
import { RoomFacts, stepOf, taskName, withState } from "./room-facts";
import { SkipSheet } from "./skip-sheet";
import { UndoBar, useUndo } from "./undo-bar";

const SAID: Record<HkState, string> = { dirty: "set to dirty", cleaning: "started", clean: "is clean", inspected: "inspected" };

export function MyRooms({ mine, name, canReport, canUpdate }: { mine: HkMine; name: string; canReport: boolean; canUpdate: boolean }) {
  const [rooms, change] = useOptimistic(mine.rooms, (list: HkRoom[], next: HkRoom) => list.map((r) => (r._id === next._id ? next : r)));
  const [, start] = useTransition();
  const [skipping, setSkipping] = useState<HkRoom | null>(null);
  const [opened, setOpened] = useState<HkRoom | null>(null);
  const { undo, offer, clear } = useUndo();

  const finished = (list: HkRoom[]) => list.filter((r) => stepOf(r) === "done").length;
  const done = Math.min(mine.total, Math.max(0, mine.done + finished(rooms) - finished(mine.rooms)));
  const open = rooms.filter((r) => ["todo", "doing"].includes(stepOf(r)));
  const next = open.find((r) => stepOf(r) === "doing") ?? open.find((r) => r._id === mine.next) ?? open[0];
  const later = open.filter((r) => r !== next);
  const skipped = rooms.filter((r) => stepOf(r) === "skipped");
  const blocked = rooms.filter((r) => stepOf(r) === "blocked");
  const ready = rooms.filter((r) => stepOf(r) === "done");

  const save = (preview: HkRoom, action: () => Promise<Result<unknown>>, after?: () => void) =>
    start(async () => {
      change(preview);
      const result = await action().catch(() => ({ success: false, message: "No connection. Try again." }));
      if (result.success) return after?.();
      clear();
      toast.error(result.message ?? "Could not save. Try again.");
    });

  const move = (room: HkRoom, hk: HkState) => {
    const before = room.hk;
    if ("vibrate" in navigator) navigator.vibrate(12);
    save(withState(room, hk), () => setRoomState(room._id, hk), () => offer(`Room ${room.number} ${SAID[hk]}`, () => save(room, () => restoreRoomState(room._id, hk, before))));
  };

  const skip = (room: HkRoom, reason: SkipReason, note: string) => {
    setSkipping(null);
    setOpened(null);
    if (!room.task) return toast.error("This room has no cleaning task today.");
    save({ ...room, hk: "dirty", task: { ...room.task, status: "skipped", skipReason: reason, note } }, () => skipRoom(room._id, room.hk, reason, note));
  };

  const section = (title: string, list: HkRoom[]) =>
    list.length > 0 && (
      <section className="mt-6">
        <h2 className="mb-2 flex items-baseline justify-between text-lg font-semibold">{title}<span className="font-sans text-sm font-normal text-muted-foreground tabular-nums">{list.length}</span></h2>
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {list.map((room) => {
            const step = stepOf(room);
            return (
              <li key={room._id} className="flex items-stretch overflow-hidden rounded-xl border bg-card">
                <button type="button" onClick={() => setOpened(room)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-3 text-left transition-colors active:bg-muted" aria-label={`Room ${room.number}, more options`}>
                  <RoomTag number={room.number} state={room.state} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{step === "skipped" && room.task?.skipReason ? LABELS[room.task.skipReason] : taskName(room)}</span>
                    {step === "done" ? <span className="text-sm text-muted-foreground">{LABELS[room.hk]}</span> : <RoomFacts room={room} className="mt-1 gap-x-3 gap-y-1 text-xs [&_svg]:size-3.5" />}
                  </span>
                </button>
                {canUpdate && (step === "todo" || step === "skipped") && (
                  <button type="button" onClick={() => move(room, "cleaning")} className="press m-2 ml-1 flex min-w-[4.75rem] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground"><BrushCleaning className="size-5" />Start</button>
                )}
                {(step === "done" || step === "blocked") && <span className="mr-3 grid place-items-center text-muted-foreground"><Ellipsis className="size-5" aria-hidden /></span>}
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <header>
        <p className="text-sm text-muted-foreground">{weekdayDate(mine.date)}</p>
        <div className="flex items-end justify-between gap-4">
          <h1 className="text-[1.7rem] leading-tight font-semibold">{done >= mine.total && mine.total > 0 ? `All done, ${name}` : `Hello, ${name}`}</h1>
          <p className="text-lg font-semibold whitespace-nowrap tabular-nums">{done} of {mine.total}</p>
        </div>
        <div className="mt-2.5 flex h-3 gap-1" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={mine.total} aria-label="Rooms done">
          {Array.from({ length: Math.min(mine.total, 24) }, (_, i) => <span key={i} className={cn("flex-1 rounded-full transition-colors duration-300", i < Math.round((done / mine.total) * Math.min(mine.total, 24)) ? "bg-ready" : "bg-border")} />)}
        </div>
      </header>

      {next ? (
        <article key={next._id} className="spring-in mt-5 overflow-hidden rounded-2xl border bg-card shadow-[0_14px_34px_-26px_rgb(0_0_0/0.5)]">
          <div className="flex gap-4 p-4 sm:gap-6 sm:p-6">
            <RoomTag number={next.number} state={next.state} size="lg" className="tag-swing max-[359px]:text-[1.6rem]" />
            <div className="min-w-0 flex-1 py-1">
              <h2 className="text-xl leading-tight font-semibold">{taskName(next)}</h2>
              <p className="text-sm text-muted-foreground">{[next.typeName, next.floor && `floor ${next.floor}`].filter(Boolean).join(", ")}</p>
              <RoomFacts room={next} className="mt-3 flex-col" />
            </div>
          </div>
          {(next.note || next.task?.note) && <p className="mx-4 mb-4 rounded-lg bg-brass-soft px-3 py-2.5 text-sm sm:mx-6">{[next.note, next.task?.note].filter(Boolean).join(". ")}</p>}
          {canUpdate && (
            <div className="px-3 sm:px-6">
              {stepOf(next) === "doing" ? (
                <Button onClick={() => move(next, "clean")} className="h-[4.5rem] w-full rounded-xl bg-ready text-xl font-semibold text-on-state hover:bg-ready/90 [&_svg]:size-6!"><Check />Mark clean</Button>
              ) : (
                <Button onClick={() => move(next, "cleaning")} className="h-[4.5rem] w-full rounded-xl text-xl font-semibold [&_svg]:size-6!"><BrushCleaning />Start cleaning</Button>
              )}
            </div>
          )}
          <div className={cn("grid gap-2 p-3 sm:px-6 sm:pb-6", canReport && canUpdate && "grid-cols-2")}>
            {canUpdate && <Button variant="ghost" className="h-12 bg-muted" onClick={() => setSkipping(next)}><DoorClosed />Could not clean</Button>}
            {canReport && <ReportProblem room={next} trigger={<Button variant="ghost" className="h-12 bg-muted"><Wrench />Report a problem</Button>} />}
          </div>
        </article>
      ) : (
        <div className="mt-5 rounded-2xl border bg-card">
          <EmptyState icon={CircleCheckBig} title={mine.total ? "Every room is finished" : "No rooms for you yet"} text={mine.total ? "New rooms will show here if a guest checks out." : "Your lead will assign rooms. They appear here on their own."} />
        </div>
      )}

      {section("Next rooms", later)}
      {section("Could not clean", skipped)}
      {section("Finished", ready)}
      {section("Blocked", blocked)}

      <ResponsiveDialog title={opened ? `Room ${opened.number}` : "Room"} description={opened ? taskName(opened) : undefined} open={Boolean(opened)} onOpenChange={(isOpen) => !isOpen && setOpened(null)}>
        {opened && (
          <div className="grid gap-2.5 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <RoomFacts room={opened} className="mb-1" />
            {(opened.note || opened.task?.note) && <p className="rounded-lg bg-brass-soft px-3 py-2.5 text-sm">{[opened.note, opened.task?.note].filter(Boolean).join(". ")}</p>}
            {canUpdate && opened.state !== "blocked" && (
              <>
                {opened.hk === "dirty" && <Button className="h-14 text-base" onClick={() => { setOpened(null); move(opened, "clean"); }}><Check />Mark clean</Button>}
                {(opened.hk === "clean" || opened.hk === "inspected") && <Button variant="outline" className="h-14 text-base" onClick={() => { setOpened(null); move(opened, "dirty"); }}><BrushCleaning />Needs cleaning again</Button>}
                {opened.hk === "dirty" && opened.task?.status !== "skipped" && <Button variant="outline" className="h-14 text-base" onClick={() => { setOpened(null); setSkipping(opened); }}><DoorClosed />Could not clean</Button>}
              </>
            )}
            {canReport && <ReportProblem room={opened} trigger={<Button variant="outline" className="h-14 text-base"><Wrench />Report a problem</Button>} />}
          </div>
        )}
      </ResponsiveDialog>
      <SkipSheet room={skipping} onClose={() => setSkipping(null)} onSkip={skip} />
      <UndoBar undo={undo} onClose={clear} />
    </div>
  );
}
