"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { clearLesson, saveLesson, weekOf } from "@/actions/desk-timetable";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { WEEKDAYS, type Period, type Ref, type SectionRef, type StaffRef, type TimetableEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SelectField, TextField } from "./fields";

/** Something that can be placed in the week: a subject for one section, with its teacher when one is assigned. */
export type Lesson = { key: string; section: SectionRef; subject: Ref; teacher: StaffRef | null; room: string };
type Cell = { weekday: number; period: number };
type Change = { put: TimetableEntry } | { drop: string };

const at = (list: TimetableEntry[], cell: Cell) => list.find((e) => e.weekday === cell.weekday && e.period === cell.period);
const spot = (cell: Cell) => `${cell.weekday}:${cell.period}`;

/**
 * The week of one section or one teacher. Two ways to fill it: pick a lesson and click the free cells,
 * or open one cell and choose. Cells where the other side is busy are marked before anything is saved.
 */
export function TimetableEditor({ view, periods, workingDays, entries, lessons, teachers, editable, today }: { view: "section" | "teacher"; periods: Period[]; workingDays: number[]; entries: TimetableEntry[]; lessons: Lesson[]; teachers: StaffRef[]; editable: boolean; today: number }) {
  const [shown, apply] = useOptimistic(entries, (list, change: Change) => ("put" in change ? [...list.filter((e) => e.weekday !== change.put.weekday || e.period !== change.put.period), change.put] : list.filter((e) => e._id !== change.drop)));
  const [picked, setPicked] = useState<string | null>(null);
  const [room, setRoom] = useState("");
  const [given, setGiven] = useState<Record<string, StaffRef>>({});
  const [busy, setBusy] = useState<{ key: string; cells: Map<string, TimetableEntry> } | null>(null);
  const [editing, setEditing] = useState<Cell | null>(null);
  const [day, setDay] = useState(workingDays.includes(today) ? today : (workingDays[0] ?? 1));
  const [, start] = useTransition();
  const grid = useRef<HTMLDivElement>(null);

  const rows = [...periods].sort((a, b) => a.start.localeCompare(b.start));
  const days = WEEKDAYS.filter((d) => workingDays.includes(d.value));
  const teacherOf = (lesson: Lesson) => lesson.teacher ?? given[lesson.key] ?? null;
  const brush = lessons.find((l) => l.key === picked) ?? null;
  const ready = Boolean(brush && busy?.key === brush.key);
  const clash = (cell: Cell) => (ready ? busy?.cells.get(spot(cell)) : undefined);
  const matches = (e: TimetableEntry, l: Lesson) => e.section._id === l.section._id && e.subject._id === l.subject._id;

  const pick = (lesson: Lesson, teacher = teacherOf(lesson)) => {
    if (picked === lesson.key && teacher === teacherOf(lesson)) return setPicked(null);
    setPicked(lesson.key);
    setBusy(null);
    setRoom(lesson.room);
    if (!teacher) return;
    start(async () => {
      const week = await weekOf(view === "section" ? { teacher: teacher._id } : { section: lesson.section._id });
      if (!week) {
        setPicked(null);
        return void toast.error("Could not check the free periods. Try again.");
      }
      const others = week.filter((e) => (view === "section" ? e.section._id !== lesson.section._id : e.teacher._id !== teacher._id));
      setBusy({ key: lesson.key, cells: new Map(others.map((e) => [spot(e), e])) });
    });
  };

  function restore(e: TimetableEntry) {
    put(e, { section: e.section, subject: e.subject }, e.teacher, e.room, false);
  }

  function put(cell: Cell, lesson: Pick<Lesson, "section" | "subject">, teacher: StaffRef, where: string, offerUndo = true) {
    const before = at(shown, cell);
    start(async () => {
      apply({ put: { _id: `new:${spot(cell)}`, weekday: cell.weekday, period: cell.period, section: lesson.section, subject: lesson.subject, teacher, room: where } });
      const result = await saveLesson({ section: lesson.section._id, weekday: cell.weekday, period: cell.period, subject: lesson.subject._id, teacher: teacher._id, room: where });
      if (!result.success) toast.error(result.message ?? "Could not save this lesson. Try again.");
      else if (before && offerUndo) toast(`${before.subject.name} replaced with ${lesson.subject.name}`, { action: { label: "Undo", onClick: () => restore(before) } });
    });
  }

  const drop = (entry: TimetableEntry) => {
    if (entry._id.startsWith("new:")) return;
    start(async () => {
      apply({ drop: entry._id });
      const result = await clearLesson(entry._id);
      if (!result.success) toast.error(result.message ?? "Could not remove this lesson. Try again.");
      else toast(`${entry.subject.name} removed`, { action: { label: "Undo", onClick: () => restore(entry) } });
    });
  };

  const press = (cell: Cell) => {
    if (!editable) return;
    if (!brush) return setEditing(cell);
    const teacher = teacherOf(brush);
    if (!teacher) return void toast.error(`Choose who teaches ${brush.subject.name} first.`);
    if (!ready) return;
    const now = at(shown, cell);
    if (now && matches(now, brush)) return drop(now);
    const other = clash(cell);
    if (other) return void toast.error(view === "section" ? `${teacher.name} teaches ${other.section.label} in this period.` : `${other.section.label} has ${other.subject.name} with ${other.teacher.name} in this period.`);
    if (now && view === "teacher") return void toast.error(`Remove ${now.subject.name} for ${now.section.label} from this period first.`);
    put(cell, brush, teacher, room.trim());
  };

  const keys = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.matches("input, select") || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") return setPicked(null);
    if (/^[1-9]$/.test(e.key) && lessons[Number(e.key) - 1]) {
      e.preventDefault();
      return pick(lessons[Number(e.key) - 1]);
    }
    const cell = target.dataset.cell?.split(":").map(Number);
    if (!cell) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const entry = at(shown, { weekday: cell[0], period: cell[1] });
      if (entry) drop(entry);
      return;
    }
    const cols = days.map((d) => d.value as number);
    const lines = rows.filter((p) => !p.isBreak).map((p) => p.no);
    const x = cols.indexOf(cell[0]) + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0);
    const y = lines.indexOf(cell[1]) + (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    grid.current?.querySelector<HTMLElement>(`[data-cell="${cols[x]}:${lines[y]}"]`)?.focus();
  };

  const face = (entry: TimetableEntry) => (
    <>
      <span className="block truncate font-medium">{entry.subject.name}</span>
      <span className="block truncate text-xs text-muted-foreground">{view === "section" ? entry.teacher.name : entry.section.label}{entry.room && `, ${entry.room}`}</span>
    </>
  );

  return (
    <div className={cn("grid items-start gap-4", editable && "xl:grid-cols-[14.5rem_minmax(0,1fr)]")} onKeyDown={editable ? keys : undefined}>
      {editable && (
        <aside className="hidden rounded-xl border bg-card p-3 md:block xl:sticky xl:top-20">
          <p className="px-1 text-sm font-medium">{brush ? "Now click the free periods" : "Pick a lesson to place"}</p>
          {lessons.length ? (
            <ul className="mt-2 flex flex-wrap gap-1 xl:grid xl:max-h-[calc(100dvh-14rem)] xl:overflow-y-auto">
              {lessons.map((l, i) => {
                const teacher = teacherOf(l);
                const placed = shown.filter((e) => matches(e, l)).length;
                const on = picked === l.key;
                return (
                  <li key={l.key} className={cn("rounded-lg border border-transparent", on && "border-primary bg-brand-soft")}>
                    <button type="button" aria-pressed={on} onClick={() => pick(l)} className="press flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted">
                      <span className="w-4 shrink-0 text-center text-xs text-muted-foreground tabular-nums">{i < 9 ? i + 1 : ""}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm">{view === "section" ? l.subject.name : `${l.section.label}, ${l.subject.name}`}</span>{view === "section" && <span className={cn("block truncate text-xs", teacher ? "text-muted-foreground" : "text-warning")}>{teacher?.name ?? "No teacher yet"}</span>}</span>
                      <span title={`${placed} a week`} className={cn("shrink-0 text-xs tabular-nums", placed ? "text-muted-foreground" : "font-semibold text-warning")}>{placed}</span>
                    </button>
                    {on && (
                      <div className="grid gap-1.5 px-2 pb-2">
                        {!l.teacher && (
                          <NativeSelect aria-label={`Teacher for ${l.subject.name}`} value={teacher?._id ?? ""} onChange={(e) => { const next = teachers.find((t) => t._id === e.target.value); if (next) { setGiven((g) => ({ ...g, [l.key]: next })); pick(l, next); } }} className="w-full">
                            <NativeSelectOption value="">Choose a teacher</NativeSelectOption>
                            {teachers.map((t) => <NativeSelectOption key={t._id} value={t._id}>{t.name}</NativeSelectOption>)}
                          </NativeSelect>
                        )}
                        <Input aria-label="Room" placeholder="Room (optional)" maxLength={30} value={room} onChange={(e) => setRoom(e.target.value)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-2 px-1 text-sm text-muted-foreground">{view === "section" ? "This class has no subjects yet. Add them in Academics." : "No subjects are given to this teacher yet."}</p>}
          {brush && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setPicked(null)}><X />Stop placing</Button>}
          <p className="mt-2 hidden border-t border-(color:--rule) px-1 pt-2 text-xs text-muted-foreground xl:block">Keys 1 to 9 pick a lesson. Arrows move, Enter places, Delete clears.</p>
        </aside>
      )}

      <div ref={grid} className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full min-w-[42rem] table-fixed border-collapse text-sm">
          <thead>
            <tr className="bg-muted/50">
              <th scope="col" className="w-20 px-3 py-2 text-left text-xs font-normal text-muted-foreground">Period</th>
              {days.map((d) => <th key={d.value} scope="col" className={cn("border-l border-(color:--rule) px-2 py-2 text-left text-xs font-medium text-muted-foreground", d.value === today && "bg-(--marker)/30 text-foreground")}>{d.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => p.isBreak ? (
              <tr key={`b${p.no}-${p.start}`} className="border-t border-(color:--rule) bg-muted/40 text-xs text-muted-foreground"><th scope="row" className="px-3 py-1 text-left font-normal tabular-nums">{p.start}</th><td colSpan={days.length} className="border-l border-(color:--rule) px-2 py-1">{p.name}</td></tr>
            ) : (
              <tr key={p.no} className="border-t border-(color:--rule)">
                <th scope="row" className="px-3 py-1 text-left align-middle font-normal"><span className="block font-display font-semibold">{p.name}</span><span className="text-xs text-muted-foreground tabular-nums">{p.start}</span></th>
                {days.map((d) => {
                  const cell = { weekday: d.value, period: p.no };
                  const entry = at(shown, cell);
                  const other = clash(cell);
                  const own = Boolean(entry && brush && matches(entry, brush));
                  return (
                    <td key={d.value} className="border-l border-(color:--rule) p-0.5 align-top">
                      {editable ? (
                        <button
                          type="button"
                          data-cell={spot(cell)}
                          onClick={() => press(cell)}
                          aria-label={`${d.label} ${p.name}: ${entry ? `${entry.subject.name}, ${view === "section" ? entry.teacher.name : entry.section.label}` : "free"}${other ? `, clash with ${other.section.label}` : ""}`}
                          className={cn("group block h-14 w-full cursor-pointer rounded-md px-2 py-1 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", own && "bg-(--marker)/30 hover:bg-(--marker)/45", other && "cursor-not-allowed bg-destructive/8 hover:bg-destructive/8", brush && !ready && "cursor-progress", entry?._id.startsWith("new:") && "opacity-70")}
                        >
                          {entry ? face(entry) : other ? <span className="line-clamp-2 text-xs text-destructive">Busy with {view === "section" ? other.section.label : other.subject.name}</span> : <Plus className="mx-auto size-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />}
                        </button>
                      ) : <div className="h-14 px-2 py-1">{entry && face(entry)}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md:hidden">
        <div className="no-scrollbar -mx-4 mb-3 overflow-x-auto px-4">
          <div role="tablist" aria-label="Day" className="flex gap-1 rounded-lg bg-muted p-1">
            {days.map((d) => <button key={d.value} type="button" role="tab" aria-selected={day === d.value} onClick={() => setDay(d.value)} className={cn("press h-11 min-w-12 flex-1 cursor-pointer rounded-md text-sm text-muted-foreground", day === d.value && "bg-card font-medium text-foreground shadow-xs")}>{d.short}</button>)}
          </div>
        </div>
        <ul className="overflow-hidden rounded-xl border bg-card">
          {rows.map((p) => {
            const entry = p.isBreak ? undefined : at(shown, { weekday: day, period: p.no });
            const line = <><span className="w-16 shrink-0 pr-3 text-right"><span className="block font-display font-semibold">{p.name}</span><span className="text-xs text-muted-foreground tabular-nums">{p.start}</span></span><span className="min-w-0 flex-1 border-l border-(--margin) py-3 pl-3 text-left text-sm">{entry ? face(entry) : <span className="text-muted-foreground">{editable ? "Add a lesson" : "Free"}</span>}</span></>;
            if (p.isBreak) return <li key={`b${p.no}-${p.start}`} className="border-b border-(color:--rule) bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground last:border-b-0">{p.start} {p.name}</li>;
            return <li key={p.no} className="border-b border-(color:--rule) last:border-b-0">{editable ? <button type="button" onClick={() => setEditing({ weekday: day, period: p.no })} className="flex w-full cursor-pointer items-center px-2 active:bg-muted">{line}</button> : <div className="flex items-center px-2">{line}</div>}</li>;
          })}
        </ul>
      </div>

      {editing && (
        <CellDialog
          key={spot(editing)}
          view={view}
          cell={editing}
          title={`${WEEKDAYS[editing.weekday - 1].label}, ${periods.find((p) => p.no === editing.period && !p.isBreak)?.name ?? editing.period}`}
          entry={at(shown, editing)}
          lessons={lessons}
          teachers={teachers}
          teacherOf={teacherOf}
          onClose={() => setEditing(null)}
          onRemove={(entry) => { setEditing(null); drop(entry); }}
          onSave={(lesson, teacher, where) => { put(editing, lesson, teacher, where); setEditing(null); }}
        />
      )}
    </div>
  );
}

function CellDialog({ view, cell, title, entry, lessons, teachers, teacherOf, onClose, onRemove, onSave }: { view: "section" | "teacher"; cell: Cell; title: string; entry?: TimetableEntry; lessons: Lesson[]; teachers: StaffRef[]; teacherOf: (lesson: Lesson) => StaffRef | null; onClose: () => void; onRemove: (entry: TimetableEntry) => void; onSave: (lesson: Lesson, teacher: StaffRef, room: string) => void }) {
  const [key, setKey] = useState(entry ? (lessons.find((l) => l.subject._id === entry.subject._id && l.section._id === entry.section._id)?.key ?? "") : "");
  const [choice, setChoice] = useState("");
  const [room, setRoom] = useState(entry?.room ?? lessons[0]?.room ?? "");
  const [error, setError] = useState("");
  const [checking, check] = useTransition();
  const lesson = lessons.find((l) => l.key === key);
  const fixed = lesson && teacherOf(lesson);
  const teacher = fixed ?? teachers.find((t) => t._id === choice) ?? null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!lesson || !teacher) return;
    // In the teacher's week a save could replace another teacher's lesson, so look at the section first.
    if (view === "section") return onSave(lesson, teacher, room.trim());
    check(async () => {
      const taken = at((await weekOf({ section: lesson.section._id })) ?? [], cell);
      if (taken && taken.teacher._id !== teacher._id) return setError(`${lesson.section.label} has ${taken.subject.name} with ${taken.teacher.name} in this period.`);
      onSave(lesson, teacher, room.trim());
    });
  };

  return (
    <ResponsiveDialog open onOpenChange={(open) => !open && onClose()} title={title} description={view === "teacher" && entry ? `${entry.section.label}, ${entry.subject.name}` : undefined}>
      <form onSubmit={save} className="grid gap-4 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        {!(view === "teacher" && entry) && (
          <SelectField label={view === "section" ? "Subject" : "Section and subject"} name="lesson" required placeholder="Choose" value={key} onChange={(e) => { setKey(e.target.value); setError(""); if (!entry) setRoom(lessons.find((l) => l.key === e.target.value)?.room ?? ""); }} options={lessons.map((l) => ({ value: l.key, label: view === "section" ? l.subject.name : `${l.section.label}, ${l.subject.name}` }))} />
        )}
        {view === "section" && lesson && (fixed ? (
          <p className="text-sm"><span className="font-medium">{fixed.name}</span> <span className="text-muted-foreground">teaches {lesson.subject.name} here.</span></p>
        ) : (
          <SelectField label="Teacher" name="teacher" required placeholder="Choose a teacher" value={choice} onChange={(e) => setChoice(e.target.value)} options={teachers.map((t) => ({ value: t._id, label: t.name }))} />
        ))}
        <TextField label="Room" name="room" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={30} hint="Optional. The same room cannot be used twice in one period." />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          {entry && <Button type="button" variant="destructive" size="lg" className="flex-1 sm:flex-none" onClick={() => onRemove(entry)}>Remove</Button>}
          <Button type="submit" size="lg" disabled={checking || !lesson || !teacher} className="flex-1 sm:min-w-24 sm:flex-none">{checking ? "Checking" : "Save"}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
