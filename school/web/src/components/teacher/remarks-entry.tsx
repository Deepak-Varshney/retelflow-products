"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { saveRemarks, type RemarkInput } from "@/actions/teacher";
import { FormField } from "@/components/kit/layout";
import { readStore, useAutosave, useHydrated } from "@/components/mobile/client";
import { SaveNote } from "@/components/mobile/save-note";
import { SlideTabs } from "@/components/mobile/slide-tabs";
import { TaskBar } from "@/components/mobile/task-bar";
import { say } from "@/components/mobile/say";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SKILL_LEVELS, type RemarkSheet, type SkillLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

type Value = Omit<RemarkInput, "student">;
const MAX = 300;
const isFull = (v: Value) => v.remark.trim() !== "" && v.skills.every((s) => s.level);

export function RemarksEntry({ sheet }: { sheet: RemarkSheet }) {
  const hydrated = useHydrated();
  const store = `remarks:${sheet.exam._id}:${sheet.section._id}`;
  return <Entry key={`${store}:${hydrated}`} sheet={sheet} store={store} kept={hydrated && sheet.canEdit ? readStore<Record<string, RemarkInput>>(store) : null} />;
}

/** One student at a time, so a remark gets the whole screen. */
function Entry({ sheet, store, kept }: { sheet: RemarkSheet; store: string; kept: Record<string, RemarkInput> | null }) {
  const { rows, canEdit } = sheet;
  const [values, setValues] = useState<Value[]>(() => rows.map((row) => kept?.[row.student._id] ?? { remark: row.remark, skills: row.skills }));
  const [index, setIndex] = useState(() => Math.max(0, rows.findIndex((row) => !isFull({ remark: row.remark, skills: row.skills }))));
  const [back, setBack] = useState(false);
  const live = useRef(values);
  const send = useCallback((changed: RemarkInput[]) => saveRemarks(sheet.exam._id, sheet.section._id, changed), [sheet.exam._id, sheet.section._id]);
  const { queue, flush, state, message } = useAutosave<RemarkInput>(send, { store });

  const row = rows[index];
  const value = values[index];
  const change = (patch: Partial<Value>) => {
    const next = { ...live.current[index], ...patch };
    live.current = live.current.map((v, i) => (i === index ? next : v));
    setValues(live.current);
    queue(row.student._id, { student: row.student._id, remark: next.remark, skills: next.skills });
  };
  const go = (to: number) => {
    if (to < 0 || to >= rows.length) return;
    void flush();
    setBack(to < index);
    setIndex(to);
    window.scrollTo({ top: 0 });
  };
  const written = values.filter(isFull).length;

  return (
    <div data-task>
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <ol className="hidden max-h-[70dvh] overflow-y-auto rounded-xl border bg-card lg:block">
          {rows.map((r, i) => (
            <li key={r.student._id} className="border-b border-rule last:border-b-0">
              <button type="button" onClick={() => go(i)} aria-current={i === index ? "true" : undefined} className={cn("flex min-h-10 w-full cursor-pointer items-center gap-3 px-3 text-left text-sm hover:bg-muted", i === index && "bg-accent font-semibold text-accent-foreground hover:bg-accent")}>
                <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">{r.student.rollNo ?? "-"}</span>
                <span className="min-w-0 flex-1 truncate">{r.student.name}</span>
                {isFull(values[i]) && <span className="size-2 shrink-0 rounded-full bg-success" title="Complete" />}
              </button>
            </li>
          ))}
        </ol>

        <div>
          <div aria-hidden className="mb-4 h-1 overflow-hidden rounded-full bg-muted lg:hidden">
            <div className="h-full origin-left rounded-full bg-primary transition-transform duration-300 ease-arrive" style={{ transform: `scaleX(${(index + 1) / rows.length})` }} />
          </div>
          <section key={row.student._id} className={cn("step-in rounded-xl border bg-card p-4 lg:p-6", back && "[--from:-1.25rem]")}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold break-words">{row.student.name}</h2>
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{index + 1} of {rows.length}</span>
            </div>
            <div className="mt-4 grid gap-4">
              {value.skills.map((skill, i) => (
                <div key={skill.name} className="grid gap-1.5 md:grid-cols-[10rem_minmax(0,1fr)] md:items-center">
                  <span className="text-sm font-medium">{skill.name}</span>
                  <SlideTabs
                    label={skill.name}
                    disabled={!canEdit}
                    value={skill.level}
                    options={SKILL_LEVELS.map((level) => ({ value: level, label: say(level) }))}
                    onChange={(level) => change({ skills: value.skills.map((s, j) => (j === i ? { ...s, level: level as SkillLevel } : s)) })}
                  />
                </div>
              ))}
              <FormField label="Remark" name="remark" hint={canEdit ? `${value.remark.length} of ${MAX} letters. Families read this on the report card.` : undefined}>
                <Textarea id="remark" value={value.remark} disabled={!canEdit} maxLength={MAX} onChange={(e) => change({ remark: e.target.value })} className="min-h-28" />
              </FormField>
            </div>
          </section>
        </div>
      </div>

      <TaskBar>
        <Button variant="outline" size="lg" className="h-13 w-13 shrink-0 rounded-xl" aria-label="Previous student" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft className="size-5" /></Button>
        <div className="min-w-0 flex-1">
          <p className="font-display leading-tight font-semibold tabular-nums">{written} of {rows.length} complete</p>
          {canEdit ? <SaveNote state={state} message={message} onRetry={flush} /> : <p className="text-[0.8125rem] text-muted-foreground">Closed for changes</p>}
        </div>
        <Button size="lg" className="h-13 shrink-0 rounded-xl px-5 text-base" disabled={index === rows.length - 1} onClick={() => go(index + 1)}>Next<ChevronRight /></Button>
      </TaskBar>
    </div>
  );
}
