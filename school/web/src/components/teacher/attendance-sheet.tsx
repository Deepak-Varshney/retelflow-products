"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CloudOff, LoaderCircle, LockKeyhole, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { readSheet, saveSheet } from "@/actions/teacher";
import { attempt, isUnsure, newKey, readStore, useHydrated, writeStore } from "@/components/mobile/client";
import { InkTick } from "@/components/mobile/ruled";
import { plural } from "@/components/mobile/say";
import { TaskBar } from "@/components/mobile/task-bar";
import { Button } from "@/components/ui/button";
import { time } from "@/lib/format";
import type { AttendanceSheet, AttendanceStatus } from "@/lib/types";
import { CorrectionDialog, MarkDialog } from "./attendance-dialogs";
import { StudentMarkRow, type Mark } from "./attendance-row";

type Marks = Record<string, Mark>;
/** A save whose answer never arrived. It has to be settled before anything newer can be sent. */
type Sent = { key: string; version: number | null; marks: Marks };
type Draft = { version: number | null; marks: Marks; sent: Sent | null };
type Phase = { name: "idle" | "saving" | "saved" | "offline" | "conflict" | "error"; text?: string };

const NEXT: Record<AttendanceStatus, AttendanceStatus> = { present: "absent", absent: "late", late: "present", leave: "present" };

const marksOf = (sheet: AttendanceSheet): Marks => Object.fromEntries(sheet.students.map((s) => [s._id, { status: s.status, note: s.note }]));
/** Only the students who are not simply present. The server fills in the rest. */
const exceptionsOf = (marks: Marks) => Object.entries(marks).filter(([, m]) => m.status !== "present" || m.note).map(([student, m]) => ({ student, status: m.status, ...(m.note ? { note: m.note } : {}) }));
const same = (a: Marks, b: Marks) => JSON.stringify(exceptionsOf(a)) === JSON.stringify(exceptionsOf(b));

export function AttendanceSheetView({ sheet, userId }: { sheet: AttendanceSheet; userId: string }) {
  const hydrated = useHydrated();
  const store = `attendance:${userId}:${sheet.section._id}:${sheet.date}:${sheet.period}`;
  // The server draws the sheet; the phone then restarts it from any marks it still holds.
  return <Sheet key={`${store}:${hydrated}`} first={sheet} store={store} draft={hydrated && sheet.canEdit ? readStore<Draft>(store) : null} ready={hydrated} />;
}

function Sheet({ first, store, draft, ready }: { first: AttendanceSheet; store: string; draft: Draft | null; ready: boolean }) {
  const router = useRouter();
  const [sheet, setSheet] = useState(first);
  const [base, setBase] = useState(() => marksOf(first));
  const [saved, setSaved] = useState(first.saved);
  const [marks, setMarks] = useState<Marks>(() => {
    const start = marksOf(first);
    for (const [id, mark] of Object.entries(draft?.marks ?? {})) if (start[id]) start[id] = mark;
    return start;
  });
  const [restored, setRestored] = useState(Boolean(draft));
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [told, setTold] = useState(0);
  const [menu, setMenu] = useState<{ id: string; open: boolean } | null>(null);

  // What the async save reads. State above is only for drawing.
  const live = useRef(marks);
  const version = useRef(draft ? draft.version : first.version);
  const sent = useRef<Sent | null>(draft?.sent ?? null);
  const busy = useRef(false);
  const again = useRef(false);

  const keep = useCallback(() => writeStore(store, { version: version.current, marks: live.current, sent: sent.current } satisfies Draft), [store]);

  const setMark = useCallback(
    (id: string, change: Partial<Mark>) => {
      again.current = false;
      live.current = { ...live.current, [id]: { ...live.current[id], ...change } };
      setMarks(live.current);
      setPhase((now) => (now.name === "saving" ? now : { name: "idle" }));
      setRestored(false);
      keep();
    },
    [keep],
  );

  const tap = useCallback(
    (id: string) => {
      const status = NEXT[live.current[id].status];
      navigator.vibrate?.(status === "present" ? 6 : 12);
      setMark(id, { status });
    },
    [setMark],
  );

  const openMenu = useCallback((id: string) => setMenu({ id, open: true }), []);

  /** The server has `from`. Anything tapped since then stays unsaved. */
  const settle = useCallback(
    (from: Sent, next: { version: number; alerted: number }) => {
      if (sent.current?.key !== from.key) return;
      sent.current = null;
      version.current = next.version;
      setBase(from.marks);
      setSaved(true);
      setTold(next.alerted);
      setRestored(false);
      again.current = false;
      if (same(from.marks, live.current)) {
        writeStore(store, null);
        setPhase({ name: "saved" });
      } else {
        keep();
        setPhase({ name: "idle" });
      }
    },
    [keep, store],
  );

  const send = useCallback(
    async (what: Sent) => {
      sent.current = what;
      keep();
      const call = saveSheet({
        section: first.section._id,
        date: first.date,
        period: first.period,
        ...(first.subject ? { subject: first.subject._id } : {}),
        version: what.version,
        clientKey: what.key,
        exceptions: exceptionsOf(what.marks),
      });
      // On a slow line the answer can come after we stopped waiting. Take it when it does.
      call.then((late) => { if (late.success && late.data) settle(what, late.data); }, () => {});
      const result = await attempt(() => call, 15);
      if (result.success && result.data) {
        settle(what, result.data);
        return true;
      }
      if (isUnsure(result)) {
        again.current = true;
        setPhase({ name: "offline", text: result.message });
        return false;
      }
      sent.current = null;
      keep();
      const text = result.message ?? "Not saved. Try again.";
      setPhase({ name: text.startsWith("Someone else updated") ? "conflict" : "error", text });
      return false;
    },
    [first, keep, settle],
  );

  const save = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    again.current = false;
    setPhase({ name: "saving" });
    const now = live.current;
    const open = sent.current;
    // Repeat an unanswered save exactly as it was. If marks changed since, they follow as a second save.
    const settled = !open || (await send(open));
    if (settled && !(open && same(open.marks, now))) {
      setPhase({ name: "saving" });
      await send({ key: newKey(), version: version.current, marks: live.current });
    }
    busy.current = false;
  }, [send]);

  useEffect(() => {
    const online = () => again.current && void save();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [save]);

  const takeLatest = async (keepMine: boolean) => {
    setPhase({ name: "saving" });
    const result = await attempt(() => readSheet(first.section._id, first.date, first.period), 15);
    if (!result.success || !result.data) return setPhase({ name: "conflict", text: result.message });
    const latest = result.data;
    const theirs = marksOf(latest);
    if (keepMine) for (const [id, mark] of Object.entries(live.current)) if (theirs[id]) theirs[id] = mark;
    version.current = latest.version;
    sent.current = null;
    live.current = theirs;
    setSheet(latest);
    setBase(marksOf(latest));
    setSaved(latest.saved);
    setMarks(theirs);
    if (keepMine) return save();
    writeStore(store, null);
    setPhase({ name: "idle" });
  };

  const counts = useMemo(() => {
    const total = { present: 0, absent: 0, late: 0, leave: 0 };
    for (const mark of Object.values(marks)) total[mark.status] += 1;
    return total;
  }, [marks]);

  const dirty = !saved || !same(marks, base);
  const picked = menu ? sheet.students.find((s) => s._id === menu.id) : undefined;
  const asksCorrection = sheet.locked && !sheet.canEdit;

  return (
    <div data-task>
      {restored && (
        <p role="status" className="mb-3 flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-marker/25 px-3.5 py-1 text-sm">
          <span className="py-1.5">These marks were kept on this phone and are not saved yet.</span>
          <button
            type="button"
            className="press min-h-11 cursor-pointer font-semibold underline underline-offset-4 lg:min-h-8"
            onClick={() => {
              live.current = marksOf(first);
              version.current = first.version;
              sent.current = null;
              setMarks(live.current);
              setRestored(false);
              writeStore(store, null);
            }}
          >
            Start again
          </button>
        </p>
      )}
      {asksCorrection && (
        <p className="mb-3 flex items-center gap-2 rounded-lg bg-muted px-3.5 py-2.5 text-sm text-muted-foreground">
          <LockKeyhole className="size-4 shrink-0" />
          {sheet.saved ? "This sheet is locked. Tap a student to ask for a correction." : "This sheet was not marked in time and is now locked. The office can still mark it."}
        </p>
      )}
      {!sheet.canEdit && !sheet.locked && <p className="mb-3 rounded-lg bg-muted px-3.5 py-2.5 text-sm text-muted-foreground">You can see this sheet. The class teacher or the teacher of this lesson marks it.</p>}

      <ul className="overflow-hidden rounded-xl border bg-card select-none md:columns-2 md:gap-0 xl:columns-3">
        {sheet.students.map((student) => (
          <StudentMarkRow
            key={student._id}
            student={student}
            mark={marks[student._id]}
            mode={sheet.canEdit ? "mark" : asksCorrection && sheet.saved ? "correct" : "read"}
            onTap={asksCorrection ? openMenu : tap}
            onMenu={openMenu}
          />
        ))}
      </ul>

      {sheet.canEdit ? (
        <TaskBar>
          <div className="relative flex min-w-0 flex-1 items-center gap-3">
            <span className="relative grid h-12 w-11 shrink-0 place-items-center">
              <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-margin" />
              {phase.name === "saved" && <InkTick draw className="relative" />}
              {phase.name === "saving" && <LoaderCircle className="relative size-6 animate-spin rounded-full bg-card p-0.5 text-primary" />}
              {(phase.name === "offline" || phase.name === "error") && <CloudOff className="relative size-6 rounded-full bg-card p-0.5 text-destructive" />}
              {phase.name === "conflict" && <TriangleAlert className="relative size-6 rounded-full bg-card p-0.5 text-warning" />}
            </span>
            <div className="min-w-0 leading-tight" aria-live="polite">
              <p className="font-display text-[1.05rem] font-semibold tabular-nums">
                {counts.present} present, <span className={counts.absent ? "text-destructive" : undefined}>{counts.absent} absent</span>
              </p>
              <p className="mt-0.5 text-[0.8125rem] text-muted-foreground tabular-nums">
                {phase.name === "saved" && (told ? `Saved. ${plural(told, "family", "families")} told.` : "Saved")}
                {phase.name === "saving" && "Saving"}
                {phase.name === "offline" && <span className="text-destructive">Not saved. No connection, so the marks are kept on this phone.</span>}
                {(phase.name === "error" || phase.name === "conflict") && <span className="text-destructive">{phase.text}</span>}
                {phase.name === "idle" && ([counts.late && `${counts.late} late`, counts.leave && `${counts.leave} on leave`].filter(Boolean).join(", ") || (dirty ? "Tap a name to change it" : sheet.takenAt ? `Saved at ${time(sheet.takenAt)}` : "Saved"))}
              </p>
            </div>
          </div>
          {phase.name === "conflict" ? (
            <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
              <Button size="lg" variant="outline" onClick={() => takeLatest(false)}>See latest</Button>
              <Button size="lg" onClick={() => takeLatest(true)}>Save mine</Button>
            </div>
          ) : dirty || phase.name === "saving" ? (
            <Button size="lg" className="h-13 min-w-24 shrink-0 rounded-xl px-5 text-base" disabled={!ready || phase.name === "saving"} onClick={save}>{phase.name === "offline" ? "Try again" : "Save"}</Button>
          ) : (
            <Button size="lg" variant="outline" className="h-13 min-w-24 shrink-0 rounded-xl px-5 text-base" onClick={() => router.push("/teacher")}><Check />Done</Button>
          )}
        </TaskBar>
      ) : (
        <div className="h-24 lg:h-10" />
      )}

      {picked && sheet.canEdit && <MarkDialog key={picked._id} student={picked} mark={marks[picked._id]} open={menu!.open} onOpenChange={(open) => setMenu({ id: picked._id, open })} onSave={(mark) => { setMark(picked._id, mark); setMenu({ id: picked._id, open: false }); }} />}
      {picked && asksCorrection && (
        <CorrectionDialog
          key={picked._id}
          student={picked}
          sheet={{ section: sheet.section._id, date: sheet.date, period: sheet.period }}
          open={menu!.open}
          onOpenChange={(open) => setMenu({ id: picked._id, open })}
          onDone={(message) => { toast.success(message); setMenu({ id: picked._id, open: false }); }}
        />
      )}
    </div>
  );
}
