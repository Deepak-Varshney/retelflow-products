"use client";

import { useState } from "react";
import { promoteSection } from "@/actions/desk-setup";
import { ConfirmButton, StatusBadge } from "@/components/kit";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money } from "@/lib/format";
import type { PromotionAction, PromotionPreview, PromotionResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { say, SelectField, TextField } from "./fields";

const WORDS: Record<PromotionAction, string> = { promote: "Promote", repeat: "Hold back", complete: "Complete" };
type Choice = { action: PromotionAction | ""; to: string };

export function PromotionTable({ preview, today, minPercent }: { preview: PromotionPreview; today: string; minPercent: number }) {
  const { rows, targets, isFinal, repeatAllowed, nextLevel } = preview;
  const usual: PromotionAction = isFinal ? "complete" : "promote";
  const allowed: PromotionAction[] = [usual, ...(repeatAllowed ? (["repeat"] as const) : [])];
  const [yearId, setYearId] = useState((targets.find((t) => (isFinal ? t.repeatSections.length : t.sections.length)) ?? targets[0])?.year._id ?? "");
  const year = targets.find((t) => t.year._id === yearId);
  const homes = (action: PromotionAction) => (action === "promote" ? year?.sections : action === "repeat" ? year?.repeatSections : []) ?? [];
  // The same section letter is the usual home, for example 7 A to 8 A.
  const letter = preview.from.label.split(" ").at(-1);
  const home = (action: PromotionAction) => { const list = homes(action); return (list.find((s) => s.label.split(" ").at(-1) === letter) ?? list[0])?._id ?? ""; };
  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(rows.map((r) => [r.student._id, { action: !isFinal || r.lastResult === "pass" || r.lastResult === "not_applicable" ? usual : "", to: "" }])));
  const [on, setOn] = useState(today);
  const [result, setResult] = useState<PromotionResult | null>(null);

  const pick = (id: string): Choice => choices[id] ?? { action: usual, to: "" };
  const target = (c: Choice) => (!c.action || c.action === "complete" ? "" : homes(c.action).some((s) => s._id === c.to) ? c.to : home(c.action));
  const set = (id: string, part: Partial<Choice>) => setChoices((all) => ({ ...all, [id]: { ...pick(id), ...part } }));
  const chosen = rows.filter((r) => pick(r.student._id).action);
  const homeless = chosen.filter((r) => pick(r.student._id).action !== "complete" && !target(pick(r.student._id)));
  const count = (action: PromotionAction) => chosen.filter((r) => pick(r.student._id).action === action).length;
  const summary = allowed.filter((a) => count(a)).map((a) => `${count(a)} to ${WORDS[a].toLowerCase()}`).join(", ");

  const run = async () => {
    const reply = await promoteSection({ fromSection: preview.from._id, on, rows: chosen.map((r) => { const c = pick(r.student._id); return { student: r.student._id, action: c.action as PromotionAction, ...(target(c) ? { toSection: target(c) } : {}) }; }) });
    if (reply.data) setResult(reply.data);
    return reply.data ? { success: true, message: `${reply.data.moved + reply.data.alreadyMoved} moved${reply.data.failed.length ? `, ${reply.data.failed.length} not moved` : ""}` } : reply;
  };

  return (
    <>
      {result && (
        <div role="status" className="mb-4 rounded-xl border bg-card px-4 py-3 text-sm">
          <p className="font-medium">{result.moved} moved{result.alreadyMoved > 0 && `, ${result.alreadyMoved} had moved already`}{result.failed.length > 0 && `, ${result.failed.length} not moved`}</p>
          {result.failed.length > 0 && <ul className="mt-2 grid gap-1">{result.failed.map((f) => <li key={f.student}><span className="font-medium">{f.name}:</span> <span className="text-destructive">{f.message}</span></li>)}</ul>}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="mb-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3">
            <SelectField label="Move into year" name="year" value={yearId} onChange={(e) => setYearId(e.target.value)} options={targets.map((t) => ({ value: t.year._id, label: t.year.name }))} />
            <TextField label="On" name="on" type="date" value={on} onChange={(e) => setOn(e.target.value)} required />
            <div className="text-sm"><p className="font-medium">{isFinal ? "Final class" : `Next: ${nextLevel?.name ?? "not set"}`}</p><p className="mt-1 text-muted-foreground">{isFinal ? "Students who complete become alumni." : homes("promote").length ? `Sections: ${homes("promote").map((s) => s.label).join(", ")}` : "Add sections for that year in Academics first."}{!repeatAllowed && " Nobody can be held back in this class."}</p></div>
          </div>
          <ul className="overflow-hidden rounded-xl border bg-card">
            {rows.map((r) => {
              const c = pick(r.student._id);
              const weak = r.attendancePercent !== null && r.attendancePercent < minPercent;
              return (
                <li key={r.student._id} className="grid items-center gap-x-4 gap-y-2 border-b border-(color:--rule) px-4 py-2.5 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_10rem_12rem]">
                  <p className="truncate text-sm font-medium"><span className="mr-2 inline-block w-6 text-right text-muted-foreground tabular-nums">{r.student.rollNo ?? "-"}</span>{r.student.name}</p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
                    {r.lastResult ? <StatusBadge status={r.lastResult}>{say(r.lastResult)}{r.percent !== null && ` ${r.percent}%`}</StatusBadge> : <span>No result</span>}
                    {r.attendancePercent !== null && <span className={cn(weak && "font-medium text-destructive")}>Attendance {r.attendancePercent}%</span>}
                    {r.duePaise > 0 && <span className="text-warning">{money(r.duePaise)} due</span>}
                  </p>
                  <NativeSelect aria-label={`What happens to ${r.student.name}`} value={c.action} onChange={(e) => set(r.student._id, { action: e.target.value as Choice["action"], to: "" })} className={cn("w-full [&>select]:h-9", c.action === "repeat" && "[&>select]:border-warning")}>
                    <NativeSelectOption value="">Decide later</NativeSelectOption>
                    {allowed.map((a) => <NativeSelectOption key={a} value={a}>{WORDS[a]}</NativeSelectOption>)}
                  </NativeSelect>
                  {c.action && c.action !== "complete" ? (
                    <NativeSelect aria-label={`New section for ${r.student.name}`} value={target(c)} onChange={(e) => set(r.student._id, { to: e.target.value })} className="w-full [&>select]:h-9">
                      {!homes(c.action).length && <NativeSelectOption value="">No section</NativeSelectOption>}
                      {homes(c.action).map((s) => <NativeSelectOption key={s._id} value={s._id}>{s.label}</NativeSelectOption>)}
                    </NativeSelect>
                  ) : <span className="hidden lg:block" />}
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 shadow-lg lg:bottom-4">
            <p className="min-w-0 text-sm">{summary || "Nobody chosen"}{rows.length > chosen.length && <span className="text-muted-foreground">, {rows.length - chosen.length} to decide later</span>}{homeless.length > 0 && <span className="block text-warning">{homeless.length} {homeless.length === 1 ? "student has" : "students have"} no section to go to</span>}</p>
            {chosen.length > 0 && on && !homeless.length && <ConfirmButton action={run} label={`Move ${chosen.length} ${chosen.length === 1 ? "student" : "students"}`} variant="default" size="lg" title={`Move ${chosen.length} from ${preview.from.label}?`} text={`${summary}. This cannot be undone in one step. If it stops midway, run it again and it continues.`} />}
          </div>
        </>
      )}
    </>
  );
}
