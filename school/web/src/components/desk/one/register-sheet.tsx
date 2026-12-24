"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { saveRegister } from "@/actions/desk-attendance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AttendanceSheet, AttendanceStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newKey } from "./client";

const MARKS: { value: AttendanceStatus; key: string; label: string; on: string }[] = [
  { value: "present", key: "p", label: "Present", on: "bg-success/14 text-success" },
  { value: "absent", key: "a", label: "Absent", on: "bg-destructive text-white dark:text-background" },
  { value: "late", key: "l", label: "Late", on: "bg-warning/18 text-warning" },
  { value: "leave", key: "v", label: "Leave", on: "bg-info/16 text-info" },
];

/** The office's register. P, A, L and V mark the row in focus, the arrows move. */
export function RegisterSheet({ sheet, editable }: { sheet: AttendanceSheet; editable: boolean }) {
  const router = useRouter();
  const [students, setStudents] = useState(sheet.students);
  const [noting, setNoting] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  // Kept for a retry of the same marks. New marks need a new key, or the server would answer "already saved".
  const saveKey = useRef("");
  const list = useRef<HTMLUListElement>(null);
  const count = (status: AttendanceStatus) => students.filter((s) => s.status === status).length;

  const change = (id: string, part: { status?: AttendanceStatus; note?: string }) => {
    setStudents((all) => all.map((s) => (s._id === id ? { ...s, ...part } : s)));
    saveKey.current = "";
    setChanged(true);
  };
  const save = () => {
    if (pending) return;
    setError("");
    saveKey.current ||= newKey();
    start(async () => {
      const exceptions = students.filter((s) => s.status !== "present" || s.note).map((s) => ({ student: s._id, status: s.status, ...(s.note ? { note: s.note } : {}) }));
      const result = await saveRegister({ section: sheet.section._id, date: sheet.date, period: sheet.period, subject: sheet.subject?._id, version: sheet.version, clientKey: saveKey.current, exceptions });
      if (!result.success) return setError(result.message ?? "Could not save. Your marks are still here, so try again.");
      const told = result.data?.alerted ?? 0;
      toast.success("Attendance saved", { description: told ? `${told} ${told === 1 ? "family" : "families"} told about an absence` : undefined });
      setChanged(false);
    });
  };

  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const keys = (e: React.KeyboardEvent, id: string, index: number) => {
    if (e.target instanceof HTMLInputElement && e.target.type === "text") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const mark = MARKS.find((m) => m.key === e.key.toLowerCase());
    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : mark ? 1 : 0;
    if (!mark && !move) return;
    e.preventDefault();
    if (mark && editable) change(id, { status: mark.value });
    list.current?.querySelectorAll<HTMLElement>("[data-row]")[index + move]?.focus();
  };

  return (
    <>
      <ul ref={list} className="divide-y divide-(--rule) overflow-hidden rounded-xl border bg-card">
        {students.map((s, i) => (
          <li key={s._id} data-row tabIndex={0} aria-label={`${s.rollNo ?? ""} ${s.name}, ${s.status}`} onKeyDown={(e) => keys(e, s._id, i)} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 outline-none focus:bg-brand-soft lg:px-4 lg:py-1.5", s.status === "absent" && "bg-destructive/6")}>
            <span className="w-8 shrink-0 text-right font-display font-semibold text-muted-foreground tabular-nums">{s.rollNo ?? "-"}</span>
            <span className="min-w-0 flex-1 basis-32"><span className="block truncate text-sm font-medium">{s.name}</span>{(s.wasAbsent || s.note) && <span className="block truncate text-xs text-muted-foreground">{s.note || "Absent last time"}</span>}</span>
            <span role="group" aria-label={`Mark ${s.name}`} className="flex gap-1 max-sm:w-full max-sm:pl-11">
              {MARKS.map((m) => (
                <button key={m.value} type="button" tabIndex={-1} disabled={!editable || pending} aria-pressed={s.status === m.value} onClick={() => change(s._id, { status: m.value })} className={cn("press h-11 flex-1 cursor-pointer rounded-md px-2 text-[0.8rem] text-muted-foreground disabled:cursor-default sm:w-16 sm:flex-none lg:h-8", s.status === m.value ? cn("font-medium", m.on) : "hover:bg-muted")}>{m.label}</button>
              ))}
              {editable && <button type="button" tabIndex={-1} aria-label={`Note for ${s.name}`} onClick={() => setNoting(noting === s._id ? null : s._id)} className={cn("press grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted lg:size-8", s.note && "text-brand")}><MessageSquareText className="size-4" /></button>}
            </span>
            {noting === s._id && <Input type="text" autoFocus aria-label={`Note for ${s.name}`} placeholder="Note, such as medical or came at 9:20" maxLength={120} value={s.note} onChange={(e) => change(s._id, { note: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setNoting(null)} className="h-9 w-full" />}
          </li>
        ))}
      </ul>
      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 shadow-lg lg:bottom-4">
        <div className="min-w-0 text-sm">
          <p className="font-medium tabular-nums">{count("present")} present, {count("absent")} absent{count("late") > 0 && `, ${count("late")} late`}{count("leave") > 0 && `, ${count("leave")} on leave`}</p>
          {error ? <p role="alert" className="text-destructive">{error} {/open it again/i.test(error) && <button type="button" className="cursor-pointer font-medium underline" onClick={() => router.refresh()}>Load the latest</button>}</p> : editable && <p className="hidden text-xs text-muted-foreground lg:block">Click a row, then press P, A, L or V. Arrows move up and down.</p>}
        </div>
        {editable && <Button size="lg" onClick={save} disabled={pending || (!changed && sheet.saved)} className="min-w-28">{pending ? "Saving" : sheet.saved ? "Save changes" : "Save"}</Button>}
      </div>
    </>
  );
}
