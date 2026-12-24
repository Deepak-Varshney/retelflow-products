"use client";

import { memo, useRef } from "react";
import { Check, EllipsisVertical } from "lucide-react";
import { say } from "@/components/mobile/say";
import type { AttendanceStatus, SheetStudent } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Mark = { status: AttendanceStatus; note: string };

export const MARK_STYLE: Record<AttendanceStatus, { row: string; pill: string }> = {
  present: { row: "", pill: "" },
  absent: { row: "bg-destructive/9", pill: "bg-destructive text-card" },
  late: { row: "bg-warning/9", pill: "bg-warning text-card" },
  leave: { row: "bg-info/9", pill: "bg-info text-card" },
};

/** One student. A tap moves to the next status, a long press opens leave and note. */
export const StudentMarkRow = memo(function StudentMarkRow({ student, mark, mode, onTap, onMenu }: { student: SheetStudent; mark: Mark; mode: "mark" | "correct" | "read"; onTap: (id: string) => void; onMenu: (id: string) => void }) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const held = useRef(false);
  const style = MARK_STYLE[mark.status];

  const release = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  return (
    <li className={cn("flex min-h-13 break-inside-avoid border-b border-rule transition-colors duration-150", style.row)}>
      <button
        type="button"
        disabled={mode === "read"}
        aria-label={`${student.rollNo ?? ""} ${student.name}, ${say(mark.status)}${mode === "mark" ? ". Tap to change" : mode === "correct" ? ". Tap to ask for a correction" : ""}`}
        className="flex min-w-0 flex-1 cursor-pointer items-stretch text-left outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default"
        onPointerDown={(e) => {
          held.current = false;
          if (mode !== "mark" || e.button !== 0) return;
          press.current = {
            x: e.clientX,
            y: e.clientY,
            timer: setTimeout(() => {
              held.current = true;
              navigator.vibrate?.(18);
              onMenu(student._id);
            }, 450),
          };
        }}
        onPointerMove={(e) => {
          if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) release();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(e) => mode === "mark" && e.preventDefault()}
        onClick={() => {
          if (held.current) held.current = false;
          else onTap(student._id);
        }}
      >
        <span className="flex w-12 shrink-0 items-center justify-end border-r border-margin pr-2 text-sm text-muted-foreground tabular-nums sm:w-14">{student.rollNo ?? "-"}</span>
        <span className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3">
          <span className="min-w-0 flex-1">
            <span className={cn("block leading-snug break-words", mark.status !== "present" && "font-medium")}>{student.name}</span>
            {(mark.note || student.wasAbsent) && <span className="block truncate text-xs text-muted-foreground">{mark.note || "Absent last time"}</span>}
          </span>
          <span className="flex w-[4.25rem] shrink-0 justify-end pr-1">
            {mark.status === "present" ? <Check className="mr-2 size-[1.15rem] text-success/70" /> : <span key={mark.status} className={cn("pop flex h-7 w-full items-center justify-center rounded-md text-[0.8125rem] font-semibold", style.pill)}>{say(mark.status)}</span>}
          </span>
        </span>
      </button>
      {mode === "mark" ? (
        <button type="button" onClick={() => onMenu(student._id)} aria-label={`Leave or note for ${student.name}`} className="grid w-11 shrink-0 cursor-pointer place-items-center text-muted-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted">
          <EllipsisVertical className="size-4" />
        </button>
      ) : (
        <span className="w-3 shrink-0" />
      )}
    </li>
  );
});
