"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Delete, Users } from "lucide-react";
import { saveMarks, submitMarks, type MarkInput } from "@/actions/teacher";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { EmptyState } from "@/components/kit/layout";
import { readStore, useAutosave, useHydrated, useMedia } from "@/components/mobile/client";
import { InkTick } from "@/components/mobile/ruled";
import { SaveNote } from "@/components/mobile/save-note";
import { TaskBar } from "@/components/mobile/task-bar";
import type { MarkRow, MarkSheet, MarkState } from "@/lib/types";
import { cn } from "@/lib/utils";

type Part = "theory" | "internal";
/** Text as typed, so "7." and an empty box are possible while entering. */
type Entry = { state: MarkState; theory: string; internal: string };
type Cell = { index: number; part: Part };

const cellId = (index: number, part: Part) => `mark-${index}-${part}`;
const textOf = (value: number | null) => (value === null ? "" : String(value));
const entryOf = (row: Pick<MarkRow, "state" | "theory" | "internal">): Entry => ({ state: row.state ?? "scored", theory: textOf(row.theory), internal: textOf(row.internal) });

/** Marks go up in halves, from 0 to the paper's maximum. */
const isBad = (text: string, max: number) => text !== "" && !(/^\d{1,4}(\.[05]?)?$/.test(text) && Number(text) <= max);
const numberOf = (text: string) => (text === "" ? null : Number(text));

export function MarksSheet({ sheet }: { sheet: MarkSheet }) {
  const hydrated = useHydrated();
  const store = `marks:${sheet.paper._id}`;
  if (!sheet.rows.length) return <div className="rounded-xl border bg-card"><EmptyState icon={Users} title="No students for this paper" text="Students who take this subject show here." /></div>;
  if (!sheet.canEdit) return <ReadOnly sheet={sheet} />;
  return <Entries key={`${store}:${hydrated}`} sheet={sheet} store={store} kept={hydrated ? readStore<Record<string, MarkInput>>(store) : null} />;
}

function ReadOnly({ sheet }: { sheet: MarkSheet }) {
  const { paper } = sheet;
  return (
    <>
      <p className="mb-3 flex items-center gap-2 rounded-lg bg-muted px-3.5 py-2 text-sm text-muted-foreground">
        {paper.status === "submitted" && <InkTick className="h-5 w-6 shrink-0" />}
        {paper.status === "submitted" ? "Submitted. The exam office can reopen this paper if a mark is wrong." : paper.examStatus === "draft" ? "Marks entry has not opened for this exam." : "You can see these marks but not change them."}
      </p>
      <ul className="overflow-hidden rounded-xl border bg-card md:columns-2 md:gap-0">
        {sheet.rows.map((row) => (
          <li key={row.student._id} className="flex min-h-12 break-inside-avoid items-stretch border-b border-rule">
            <span className="flex w-12 shrink-0 items-center justify-end border-r border-margin pr-2 text-sm text-muted-foreground tabular-nums sm:w-14">{row.student.rollNo ?? "-"}</span>
            <span className="flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-1.5">
              <span className="min-w-0 break-words">{row.student.name}</span>
              <span className="shrink-0 font-display text-lg font-semibold tabular-nums">
                {row.state === "absent" ? "AB" : row.state === "exempt" ? "EX" : row.state === null ? "-" : paper.maxInternal ? `${row.theory ?? "-"} + ${row.internal ?? "-"}` : (row.theory ?? "-")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Entries({ sheet, store, kept }: { sheet: MarkSheet; store: string; kept: Record<string, MarkInput> | null }) {
  const { paper, rows } = sheet;
  const max: Record<Part, number> = { theory: paper.maxTheory, internal: paper.maxInternal };
  const parts: Part[] = paper.maxInternal > 0 ? ["theory", "internal"] : ["theory"];
  const touch = useMedia("(pointer: coarse)");

  const [entries, setEntries] = useState<Entry[]>(() => rows.map((row) => entryOf(kept?.[row.student._id] ?? row)));
  const live = useRef(entries);
  const [active, setActive] = useState<Cell | null>(null);
  /** The first key after landing on a filled box replaces it. */
  const fresh = useRef(false);
  const [refused, setRefused] = useState(0);

  const send = useCallback((changed: MarkInput[]) => saveMarks(paper._id, changed), [paper._id]);
  const { queue, drop, flush, state, message } = useAutosave<MarkInput>(send, { store });

  const change = (index: number, patch: Partial<Entry>) => {
    const next = { ...live.current[index], ...patch };
    live.current = live.current.map((entry, i) => (i === index ? next : entry));
    setEntries(live.current);
    const student = rows[index].student._id;
    if (parts.some((part) => isBad(next[part], max[part]))) return drop(student);
    const scored = next.state === "scored";
    const theory = scored ? numberOf(next.theory) : null;
    const internal = scored && parts.length > 1 ? numberOf(next.internal) : null;
    queue(student, { student, state: scored && theory === null && internal === null ? null : next.state, theory, internal });
  };

  const type = (index: number, part: Part, text: string) => {
    const clean = text.replace(",", ".").replace(/[^\d.]/g, "");
    change(index, { state: "scored", [part]: clean });
  };

  const focus = (index: number, part: Part) => {
    const box = document.getElementById(cellId(index, part)) as HTMLInputElement | null;
    box?.focus({ preventScroll: true });
    box?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const move = (from: Cell, step: 1 | -1, sameColumn = false) => {
    let { index } = from;
    let at = parts.indexOf(from.part);
    if (sameColumn) index += step;
    else {
      at += step;
      if (at < 0 || at >= parts.length || live.current[index].state !== "scored") {
        index += step;
        at = step > 0 ? 0 : parts.length - 1;
      }
    }
    if (index < 0) return;
    if (index >= rows.length) {
      void flush();
      (document.activeElement as HTMLElement | null)?.blur();
      return setActive(null);
    }
    focus(index, parts[at]);
  };

  const flag = (index: number, to: "absent" | "exempt") => {
    if (live.current[index].state === to) return change(index, { state: "scored" });
    change(index, { state: to, theory: "", internal: "" });
    if (index + 1 < rows.length) focus(index + 1, "theory");
  };

  const press = (key: string) => {
    if (!active) return;
    const { index, part } = active;
    navigator.vibrate?.(5);
    if (key === "AB" || key === "EX") return flag(index, key === "AB" ? "absent" : "exempt");
    if (key === "next") return move(active, 1);
    const now = live.current[index][part];
    const start = fresh.current ? "" : now;
    fresh.current = false;
    if (key === "back") return type(index, part, now.endsWith(".5") ? now.slice(0, -2) : now.slice(0, -1));
    const text = key === ".5" ? (now.includes(".") ? now : `${now || "0"}.5`) : start.includes(".") ? start : `${start === "0" ? "" : start}${key}`;
    if (isBad(text, max[part])) return setRefused((n) => n + 1);
    type(index, part, text);
  };

  const rowFocus = useCallback((index: number, part: Part) => {
    fresh.current = true;
    setRefused(0);
    setActive({ index, part });
  }, []);
  // The rows are memoised, so they call through this instead of a new function every keystroke.
  const handlers = useRef<Handlers["current"]>({ type, flag, move });
  useEffect(() => {
    handlers.current = { type, flag, move };
  });

  const missing = entries.filter((e) => e.state === "scored" && parts.some((part) => e[part] === "")).length;
  const bad = entries.filter((e) => parts.some((part) => isBad(e[part], max[part]))).length;
  const current = active ? rows[active.index] : null;

  return (
    <div data-task onBlur={() => void flush()}>
      <ul className="overflow-hidden rounded-xl border bg-card">
        <li aria-hidden className="flex border-b border-rule text-xs text-muted-foreground">
          <span className="w-10 shrink-0 border-r border-margin sm:w-14" />
          <span className="flex flex-1 items-center justify-between py-2 pr-2.5 pl-3 lg:pr-4">
            Student
            <span className="flex gap-1.5 text-center lg:gap-2">
              {parts.map((part) => <span key={part} className="w-16 lg:w-20">{parts.length > 1 ? (part === "theory" ? "Theory" : "Internal") : "Marks"} /{max[part]}</span>)}
              {!touch && <span className="w-24" />}
            </span>
          </span>
        </li>
        {rows.map((row, index) => (
          <EntryRow key={row.student._id} row={row} index={index} entry={entries[index]} parts={parts.length} maxTheory={max.theory} maxInternal={max.internal} touch={touch} active={active?.index === index ? active.part : null} onFocus={rowFocus} handlers={handlers} />
        ))}
      </ul>

      <TaskBar className="block">
        {touch && active && current ? (
          <div className="step-in [--from:0rem]">
            <div className="mb-1 flex min-h-11 items-center justify-between gap-3">
              <p className="min-w-0 truncate font-medium">{current.student.rollNo !== null && `${current.student.rollNo}. `}{current.student.name}</p>
              <span className="flex shrink-0 items-center gap-1">
                {refused > 0 ? <span key={refused} role="alert" className="nudge block text-sm font-medium text-destructive">The maximum is {max[active.part]}</span> : <SaveNote state={state} message={message} onRetry={flush} />}
                <button type="button" onClick={() => setActive(null)} aria-label="Close the number pad" className="press -mr-2 grid size-11 cursor-pointer place-items-center rounded-full text-muted-foreground"><ChevronDown className="size-5" /></button>
              </span>
            </div>
            <Keypad onPress={press} state={entries[active.index].state} />
          </div>
        ) : (
          <div className="flex w-full items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-display text-[1.05rem] leading-tight font-semibold tabular-nums">{rows.length - missing} of {rows.length} entered</p>
              {bad > 0 ? <p className="text-[0.8125rem] text-destructive">{bad === 1 ? "1 mark is" : `${bad} marks are`} not valid. Use halves up to the maximum.</p> : <SaveNote state={state} message={message} onRetry={flush} />}
            </div>
            <ConfirmButton
              label="Submit"
              confirmLabel="Submit marks"
              variant="default"
              size="lg"
              className={cn("h-13 shrink-0 rounded-xl px-6 text-base", (missing > 0 || bad > 0) && "pointer-events-none opacity-50")}
              title="Submit these marks?"
              text="You cannot change them after this. The exam office can reopen the paper."
              successMessage="Marks submitted"
              action={async () => {
                if (missing || bad) return { success: false, message: "Enter every student first." };
                if (!(await flush())) return { success: false, message: "Some marks are not saved yet. Check your connection and try again." };
                return submitMarks(paper._id);
              }}
            />
          </div>
        )}
      </TaskBar>
    </div>
  );
}

type Handlers = { current: { type: (index: number, part: Part, text: string) => void; flag: (index: number, to: "absent" | "exempt") => void; move: (from: Cell, step: 1 | -1, sameColumn?: boolean) => void } };

const EntryRow = memo(function EntryRow({ row, index, entry, parts, maxTheory, maxInternal, touch, active, onFocus, handlers }: { row: MarkRow; index: number; entry: Entry; parts: number; maxTheory: number; maxInternal: number; touch: boolean; active: Part | null; onFocus: (index: number, part: Part) => void; handlers: Handlers }) {
  const boxes: { part: Part; max: number }[] = [{ part: "theory", max: maxTheory }, ...(parts > 1 ? [{ part: "internal" as const, max: maxInternal }] : [])];
  const flagText = entry.state === "absent" ? "AB" : entry.state === "exempt" ? "EX" : "";
  return (
    <li className={cn("flex min-h-14 border-b border-rule transition-colors duration-150 last:border-b-0", active && "bg-marker/15")}>
      <span className="flex w-10 shrink-0 items-center justify-end border-r border-margin pr-1.5 text-sm text-muted-foreground tabular-nums sm:w-14 sm:pr-2">{row.student.rollNo ?? "-"}</span>
      <span className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 pr-2.5 pl-3 lg:pr-4">
        <span className="min-w-0 text-[0.9375rem] leading-snug break-words">{row.student.name}</span>
        <span className="flex shrink-0 items-center gap-1.5 lg:gap-2">
          {boxes.map(({ part, max }) => {
            const wrong = isBad(entry[part], max);
            return (
              <input
                key={part}
                id={cellId(index, part)}
                aria-label={`${row.student.name}, ${part}, out of ${max}`}
                aria-invalid={wrong || undefined}
                inputMode={touch ? "none" : "decimal"}
                autoComplete="off"
                value={flagText || entry[part]}
                onFocus={(e) => { onFocus(index, part); if (!touch) e.currentTarget.select(); }}
                onChange={(e) => handlers.current.type(index, part, e.target.value)}
                onKeyDown={(e) => {
                  const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  handlers.current.move({ index, part }, step, e.key !== "Enter");
                }}
                className={cn(
                  "h-11 w-16 rounded-lg border border-input bg-card text-center font-display text-lg font-semibold tabular-nums caret-primary outline-none focus:border-primary focus:ring-3 focus:ring-ring/35 lg:h-9 lg:w-20",
                  flagText && "text-muted-foreground",
                  wrong && "border-destructive text-destructive focus:border-destructive focus:ring-destructive/30",
                )}
              />
            );
          })}
          {!touch && (
            <span className="hidden w-24 justify-end gap-1 sm:flex">
              {(["absent", "exempt"] as const).map((to) => (
                <button key={to} type="button" tabIndex={-1} aria-pressed={entry.state === to} aria-label={`${row.student.name} ${to}`} onClick={() => handlers.current.flag(index, to)} className={cn("press h-9 w-11 cursor-pointer rounded-lg text-sm font-semibold text-muted-foreground hover:bg-muted", entry.state === to && "bg-primary text-primary-foreground hover:bg-primary")}>
                  {to === "absent" ? "AB" : "EX"}
                </button>
              ))}
            </span>
          )}
        </span>
      </span>
    </li>
  );
});

const KEYS = ["1", "2", "3", "AB", "4", "5", "6", "EX", "7", "8", "9", "next", ".5", "0", "back"];
const KEY_NAMES: Record<string, string> = { AB: "Absent", EX: "Exempt", next: "Next", back: "Delete last digit", ".5": "Half mark" };

/** Our own number pad: the phone's keyboard has no Next key on every device, and hides half the list. */
function Keypad({ onPress, state }: { onPress: (key: string) => void; state: MarkState }) {
  return (
    <div className="grid grid-cols-4 gap-1.5 select-none">
      {KEYS.map((key) => {
        const on = (key === "AB" && state === "absent") || (key === "EX" && state === "exempt");
        return (
          <button
            key={key}
            type="button"
            tabIndex={-1}
            aria-label={KEY_NAMES[key]}
            // Keep the focus, and so the caret, in the mark box.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPress(key)}
            className={cn(
              "press flex h-12 cursor-pointer items-center justify-center rounded-xl border bg-card font-display text-[1.35rem] font-semibold active:bg-accent",
              (key === "AB" || key === "EX") && "text-base text-muted-foreground",
              on && "border-primary text-primary",
              key === "next" && "row-span-2 h-auto border-transparent bg-primary text-base text-primary-foreground active:bg-primary/85",
            )}
          >
            {key === "back" ? <Delete className="size-5" /> : key === "next" ? "Next" : key}
          </button>
        );
      })}
    </div>
  );
}
