"use client";

import { useOptimistic, useState, useTransition } from "react";
import { BadgeCheck, BrushCleaning, Check, ListChecks, Paintbrush, UserRound, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { assignRooms, restoreRoomState, saveRoomNote, setRoomState } from "@/actions/housekeeping";
import { RoomTag } from "@/components/hotel/room-tag";
import { Avatar, EmptyState, FormField, ResponsiveDialog, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Result } from "@/lib/base-types";
import { time, weekdayDate } from "@/lib/format";
import { LABELS, TASK_TYPES, type HkBoard, type HkRoom, type HkState, type Id, type TaskType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { StickyBar } from "../bits";
import { byFloor } from "../helpers";
import { ReportProblem } from "../report-problem";
import { RoomFacts, taskName, withState } from "./room-facts";
import { UndoBar, useUndo } from "./undo-bar";

type Staff = HkBoard["staff"][number];
type Filter = keyof HkBoard["counts"];

const FILTERS: { key: Filter; label: string; dot: string; match: (r: HkRoom) => boolean }[] = [
  { key: "dirty", label: "Dirty", dot: "bg-dirty", match: (r) => r.hk === "dirty" && r.state !== "blocked" },
  { key: "cleaning", label: "Cleaning", dot: "bg-cleaning", match: (r) => r.hk === "cleaning" && r.state !== "blocked" },
  { key: "clean", label: "Clean", dot: "bg-ready", match: (r) => r.hk === "clean" && r.state !== "blocked" },
  { key: "inspected", label: "Inspected", dot: "bg-ready", match: (r) => r.hk === "inspected" && r.state !== "blocked" },
  { key: "skipped", label: "Not cleaned", dot: "bg-danger", match: (r) => r.task?.status === "skipped" && r.hk === "dirty" },
  { key: "blocked", label: "Blocked", dot: "bg-blocked", match: (r) => r.state === "blocked" },
];

/** Moves the server accepts, in the order people want them. */
function movesFor(hk: HkState, lead: boolean): { hk: HkState; label: string; icon: typeof Check; main?: boolean }[] {
  if (hk === "dirty") return [{ hk: "clean", label: "Mark clean", icon: Check, main: true }, { hk: "cleaning", label: "Start cleaning", icon: Paintbrush }];
  if (hk === "cleaning") return [{ hk: "clean", label: "Mark clean", icon: Check, main: true }, { hk: "dirty", label: "Back to dirty", icon: BrushCleaning }];
  const redo = { hk: "dirty" as const, label: "Needs cleaning", icon: BrushCleaning };
  return hk === "clean" && lead ? [{ hk: "inspected", label: "Inspected, all good", icon: BadgeCheck, main: true }, redo] : [redo];
}

export function RoomBoard({ board, staff, lead, canUpdate, canReport }: { board: HkBoard; staff: Staff[]; lead: boolean; canUpdate: boolean; canReport: boolean }) {
  const [rooms, change] = useOptimistic(board.rooms, (list: HkRoom[], changed: HkRoom[]) => list.map((r) => changed.find((c) => c._id === r._id) ?? r));
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState<Filter | null>(null);
  const [person, setPerson] = useState<Id | "none" | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<Id>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [openId, setOpenId] = useState<Id | null>(null);
  const { undo, offer, clear } = useUndo();

  const opened = rooms.find((r) => r._id === openId) ?? null;
  const shown = rooms.filter((r) => (!filter || FILTERS.find((f) => f.key === filter)?.match(r)) && (!person || (person === "none" ? !r.task?.assignee : r.task?.assignee?._id === person)));
  const floors = byFloor(shown);

  const save = (preview: HkRoom[], action: () => Promise<Result<unknown>>, after?: () => void) =>
    start(async () => {
      change(preview);
      const result = await action().catch(() => ({ success: false, message: "No connection. Try again." }));
      if (result.success) after?.();
      else {
        clear();
        toast.error(result.message ?? "Could not save. Try again.");
      }
    });

  const move = (room: HkRoom, hk: HkState) => {
    const before = room.hk;
    setOpenId(null);
    save([withState(room, hk)], () => setRoomState(room._id, hk), () => offer(`Room ${room.number}: ${LABELS[hk].toLowerCase()}`, () => save([room], () => restoreRoomState(room._id, hk, before))));
  };

  const stopPicking = () => {
    setPicking(false);
    setPicked(new Set());
  };

  const assign = (ids: Id[], to: Staff | null, type?: TaskType) => {
    const changed = rooms.filter((r) => ids.includes(r._id)).map((r) => (r.task ? { ...r, task: { ...r.task, assignee: to && { _id: to._id, name: to.name }, type: type ?? r.task.type } } : r));
    setAssigning(false);
    stopPicking();
    save(changed, () => assignRooms(ids, to?._id ?? null, type), () => toast.success(to ? `${ids.length} room${ids.length === 1 ? "" : "s"} given to ${to.name}` : "Taken off the list"));
  };

  const tap = (room: HkRoom) => {
    if (!picking) return setOpenId(room._id);
    const next = new Set(picked);
    if (!next.delete(room._id)) next.add(room._id);
    setPicked(next);
  };

  return (
    <>
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] leading-tight font-semibold">Room board</h1>
          <p className="text-sm text-muted-foreground">{weekdayDate(board.date)}, {rooms.length} rooms</p>
        </div>
        {lead && rooms.length > 0 && <Button variant={picking ? "secondary" : "outline"} size="lg" onClick={() => (picking ? stopPicking() : setPicking(true))}>{picking ? <X /> : <ListChecks />}{picking ? "Stop" : "Assign"}</Button>}
      </header>

      <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key ? null : f.key)} className={cn("press flex h-14 min-w-[5.6rem] shrink-0 cursor-pointer flex-col justify-center rounded-xl border bg-card px-3 text-left", filter === f.key && "border-primary bg-accent text-accent-foreground")}>
            <span className="text-lg leading-tight font-semibold tabular-nums">{rooms.filter(f.match).length}</span>
            <span className="flex items-center gap-1.5 text-xs whitespace-nowrap"><span className={cn("size-2 rounded-full", f.dot)} />{f.label}</span>
          </button>
        ))}
      </div>

      {staff.length > 0 && (
        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0" role="group" aria-label="Filter by person">
          {staff.map((s) => (
            <button key={s._id} type="button" aria-pressed={person === s._id} onClick={() => setPerson(person === s._id ? null : s._id)} className={cn("press flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card pr-3.5 pl-1.5 text-sm", person === s._id && "border-primary bg-accent text-accent-foreground")}>
              <Avatar name={s.name} className="size-8" />{s.name.split(" ")[0]}<span className="text-muted-foreground tabular-nums">{s.done}/{s.assigned}</span>
            </button>
          ))}
          <button type="button" aria-pressed={person === "none"} onClick={() => setPerson(person === "none" ? null : "none")} className={cn("press h-11 shrink-0 cursor-pointer rounded-full border border-dashed bg-card px-4 text-sm", person === "none" && "border-primary bg-accent text-accent-foreground")}>Nobody</button>
        </div>
      )}

      {floors.map((floor) => (
        <section key={floor.floor} className="mt-5">
          <div className="mb-2 flex min-h-8 items-center justify-between">
            <h2 className="text-lg font-semibold">{floor.label}</h2>
            {picking && (
              <button type="button" onClick={() => setPicked(new Set([...picked, ...floor.rooms.map((r) => r._id)]))} className="press h-11 cursor-pointer rounded-lg px-3 text-sm font-medium text-primary">Select all</button>
            )}
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-x-1 gap-y-3 rounded-2xl border bg-card px-2 py-3.5 sm:grid-cols-[repeat(auto-fill,minmax(5.6rem,1fr))] sm:px-4">
            {floor.rooms.map((room) => {
              const on = picked.has(room._id);
              return (
                <li key={room._id} className="grid justify-items-center">
                  <button type="button" onClick={() => tap(room)} aria-pressed={picking ? on : undefined} className={cn("press relative flex cursor-pointer flex-col items-center rounded-xl p-0.5", on && "bg-accent ring-2 ring-primary")}>
                    <RoomTag number={room.number} state={room.state} />
                    <span className="mt-1.5 flex h-4 max-w-[4.4rem] items-center gap-1 text-xs text-muted-foreground">
                      {room.openTickets > 0 && <Wrench className="size-3 shrink-0 text-destructive" aria-label="Repair open" />}
                      <span className={cn("truncate", room.arrivingToday && "font-medium text-warning")}>{room.task?.assignee?.name.split(" ")[0] ?? (room.arrivingToday ? "Arriving" : room.departingToday ? "Leaving" : "Nobody")}</span>
                    </span>
                    {on && <span className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" /></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!floors.length && (
        <div className="mt-5 rounded-xl border bg-card">
          <EmptyState icon={BrushCleaning} title={rooms.length ? "No rooms match" : "No rooms yet"} text={rooms.length ? "Clear the filters to see the whole board." : "A manager can add rooms under Rooms."}>
            {rooms.length > 0 && <Button variant="outline" onClick={() => { setFilter(null); setPerson(null); }}>Show all rooms</Button>}
          </EmptyState>
        </div>
      )}

      {picking && (
        <StickyBar>
          <span className="flex-1 pl-2 text-sm font-medium" aria-live="polite">{picked.size ? `${picked.size} selected` : "Tap the rooms to give out"}</span>
          <Button size="lg" className="h-12 px-5" disabled={!picked.size || pending} onClick={() => setAssigning(true)}>Choose person</Button>
        </StickyBar>
      )}

      <AssignSheet open={assigning} count={picked.size} staff={staff} onClose={() => setAssigning(false)} onAssign={(to, type) => assign([...picked], to, type)} />

      <ResponsiveDialog title={opened ? `Room ${opened.number}` : "Room"} description={opened ? [opened.typeName, LABELS[opened.state]].join(", ") : undefined} open={Boolean(opened)} onOpenChange={(open) => !open && setOpenId(null)}>
        {opened && (
          <div className="grid gap-4 overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={opened.hk}>{LABELS[opened.hk]}</StatusBadge>
              {opened.task && <span className="text-sm text-muted-foreground">{taskName(opened)}</span>}
              {opened.task?.doneAt && opened.hk !== "dirty" && <span className="text-sm text-muted-foreground">finished {time(opened.task.doneAt)}</span>}
            </div>
            {opened.task?.status === "skipped" && <p className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">Not cleaned: {opened.task.skipReason ? LABELS[opened.task.skipReason].toLowerCase() : "no reason given"}{opened.task.note && `. ${opened.task.note}`}</p>}
            <RoomFacts room={opened} />
            {canUpdate && opened.state !== "blocked" && (
              <div className="grid gap-2">
                {movesFor(opened.hk, lead).map((m) => <Button key={m.hk} variant={m.main ? "default" : "outline"} onClick={() => move(opened, m.hk)} className={cn("h-14 text-base", m.main && "bg-ready text-on-state hover:bg-ready/90")}><m.icon />{m.label}</Button>)}
              </div>
            )}
            {lead && (
              <FormField label="Cleaned by" name="assignee">
                <NativeSelect id="assignee" value={opened.task?.assignee?._id ?? ""} disabled={pending} onChange={(e) => assign([opened._id], staff.find((s) => s._id === e.target.value) ?? null)} className="w-full [&>select]:h-9">
                  <NativeSelectOption value="">Nobody yet</NativeSelectOption>
                  {staff.map((s) => <NativeSelectOption key={s._id} value={s._id}>{s.name}</NativeSelectOption>)}
                </NativeSelect>
              </FormField>
            )}
            {canUpdate && (
              <form
                key={opened._id}
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const note = String(new FormData(e.currentTarget).get("note") ?? "");
                  save([{ ...opened, note }], () => saveRoomNote(opened._id, note), () => toast.success("Note saved"));
                }}
              >
                <FormField label="Note" name="note" className="flex-1"><Input id="note" name="note" defaultValue={opened.note} maxLength={200} placeholder="Extra pillow, baby cot" className="h-9" /></FormField>
                <Button type="submit" variant="outline" size="lg" disabled={pending}>Save</Button>
              </form>
            )}
            {canReport && <ReportProblem room={opened} trigger={<Button variant="ghost" size="lg" className="bg-muted"><Wrench />Report a problem</Button>} />}
          </div>
        )}
      </ResponsiveDialog>
      <UndoBar undo={undo} onClose={clear} />
    </>
  );
}

function AssignSheet({ open, count, staff, onClose, onAssign }: { open: boolean; count: number; staff: Staff[]; onClose: () => void; onAssign: (to: Staff | null, type?: TaskType) => void }) {
  const [type, setType] = useState("");
  const pick = (to: Staff | null) => {
    onAssign(to, (type || undefined) as TaskType | undefined);
    setType("");
  };
  return (
    <ResponsiveDialog title={`Give ${count} room${count === 1 ? "" : "s"} to`} open={open} onOpenChange={(next) => !next && onClose()}>
      <div className="overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <FormField label="Kind of cleaning" name="cleanType">
          <NativeSelect id="cleanType" value={type} onChange={(e) => setType(e.target.value)} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Keep as planned</NativeSelectOption>
            {TASK_TYPES.map((t) => <NativeSelectOption key={t} value={t}>{LABELS[t]}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <ul className="mt-4 grid gap-2">
          {staff.map((s) => (
            <li key={s._id}>
              <button type="button" onClick={() => pick(s)} className="press flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border bg-muted/50 px-3 text-left">
                <Avatar name={s.name} /><span className="min-w-0 flex-1 truncate font-medium">{s.name}</span><span className="text-sm text-muted-foreground tabular-nums">{s.assigned} room{s.assigned === 1 ? "" : "s"}</span>
              </button>
            </li>
          ))}
          <li><button type="button" onClick={() => pick(null)} className="press flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3 text-left text-muted-foreground"><UserRound className="mx-2 size-5" />Nobody for now</button></li>
        </ul>
        {!staff.length && <p className="mt-3 text-sm text-muted-foreground">No housekeepers have a login yet. Add them under Staff and logins.</p>}
      </div>
    </ResponsiveDialog>
  );
}
