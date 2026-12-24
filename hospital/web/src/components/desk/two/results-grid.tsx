"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { reviseReport, saveResults, type ResultInput } from "@/actions/lab";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { LabOrder, LabResult, ResultFlag } from "@/lib/types";
import { cn } from "@/lib/utils";
import { focusField, moveOnEnter } from "./keys";
import { Flag, isCritical, isOut, rangeText } from "./lab-bits";

const NOT_DONE = "Not done";
const NUMBER = /^-?\d+(\.\d+)?$/;
const id = (test: string, key: string) => `${test}:${key}`;

/** The saved flag while the value is unchanged. While typing, low and high only: critical limits are known to the server. */
function liveFlag(result: LabResult, value: string): ResultFlag | null {
  if (result.kind !== "number" || !NUMBER.test(value)) return null;
  if (value === (result.value ?? "") && result.flag) return result.flag;
  const n = Number(value);
  if (result.low === null && result.high === null) return null;
  return result.low !== null && n < result.low ? "low" : result.high !== null && n > result.high ? "high" : "normal";
}

/** Enter moves down, Shift and Enter moves up. With `revise` it corrects a verified report. */
export function ResultsGrid({ order: given, revise, onClose }: { order: LabOrder; revise?: boolean; onClose?: () => void }) {
  const [saved, setSaved] = useState(given);
  const order = given.version > saved.version ? given : saved;
  const rows = order.tests.flatMap((t) => t.results.map((r) => ({ test: t.test, result: r })));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [id(r.test, r.result.key), r.result.value ?? ""])));
  const [comment, setComment] = useState(order.comment);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const grid = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLTextAreaElement>(null);

  const dirty = comment !== order.comment || rows.some((r) => values[id(r.test, r.result.key)] !== (r.result.value ?? ""));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Start on the first empty box, but do not raise the keyboard on a phone.
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    const boxes = Array.from(grid.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-step]") ?? []);
    focusField(boxes.find((b) => !b.value) ?? boxes[0]);
  }, []);

  const text = (test: string, key: string) => (values[id(test, key)] ?? "").trim();
  const bad = rows.filter((r) => r.result.kind === "number" && text(r.test, r.result.key) && text(r.test, r.result.key) !== NOT_DONE && !NUMBER.test(text(r.test, r.result.key)));
  const empty = rows.filter((r) => !text(r.test, r.result.key));
  const set = (key: string, value: string) => setValues((all) => ({ ...all, [key]: value }));

  const save = (final: boolean) => {
    setError("");
    if (pending) return;
    if (bad.length) return setError(`${bad[0].result.name} is not a number. Write a number, or mark it as not done.`);
    if ((final || revise) && empty.length) return setError(`${empty[0].result.name} is empty. Fill it or mark it as not done.`);
    if (revise && reason.trim().length < 3) return setError("Write why the report is being revised.");
    const results: ResultInput[] = rows.map((r) => ({ test: r.test, key: r.result.key, value: text(r.test, r.result.key) }));
    start(async () => {
      const result = await (revise ? reviseReport(order._id, { version: order.version, results, comment: comment.trim(), reason: reason.trim() }) : saveResults(order._id, { version: order.version, results: final ? results : results.filter((r, i) => r.value || rows[i].result.value), comment: comment.trim(), final })).catch(() => null);
      if (!result?.success || !result.data) return setError(result?.message ?? "Nothing was saved. Check the connection and try again.");
      setSaved(result.data);
      setValues(Object.fromEntries(result.data.tests.flatMap((t) => t.results.map((r) => [id(t.test, r.key), r.value ?? ""]))));
      const critical = result.data.tests.flatMap((t) => t.results).filter((r) => isCritical(r.flag)).length;
      toast.success(revise ? "Report revised. The doctor is told again." : final ? `Sent for verification${critical ? ". The doctor has been told about the critical value." : ""}` : critical ? `Saved. ${critical} critical ${critical === 1 ? "value" : "values"}, please check.` : "Saved");
      if (final || revise) onClose?.();
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card" ref={grid} onKeyDown={(e) => moveOnEnter(e, () => after.current?.focus())}>
      <div className="hidden grid-cols-[minmax(0,1fr)_11rem_5rem_9rem_8rem_6rem] gap-x-4 border-b bg-muted/50 px-5 py-2 text-xs text-muted-foreground md:grid">
        <span>Test</span><span>Result</span><span>Unit</span><span>Range</span><span>Flag</span><span />
      </div>
      {order.tests.map((t) => (
        <fieldset key={t.test} className="border-b">
          <legend className="float-left w-full px-4 pt-3 pb-1 text-sm font-semibold md:px-5">{t.name}</legend>
          <ul className="clear-both">
            {t.results.map((r) => {
              const key = id(t.test, r.key);
              const value = values[key] ?? "";
              const notDone = value === NOT_DONE;
              const flag = liveFlag(r, value.trim());
              const invalid = bad.some((b) => b.test === t.test && b.result.key === r.key);
              const field = { id: key, "data-step": true, "aria-describedby": `${key}-flag`, disabled: notDone };
              return (
                <li key={r.key} className={cn("grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-4 gap-y-1 px-4 py-2 md:grid-cols-[minmax(0,1fr)_11rem_5rem_9rem_8rem_6rem] md:px-5 md:py-1", isCritical(flag) ? "bg-destructive/8" : isOut(flag) && "bg-warning/8")}>
                  <label htmlFor={key} className="text-sm">{r.name}<span className="block text-xs text-muted-foreground md:hidden">{[rangeText(r), r.unit].filter(Boolean).join(" ")}</span></label>
                  {r.kind === "choice" ? (
                    <NativeSelect {...field} value={notDone ? "" : value} onChange={(e) => set(key, e.target.value)} className="w-full">
                      <NativeSelectOption value="">{notDone ? NOT_DONE : "Choose"}</NativeSelectOption>
                      {r.choices.map((c) => <NativeSelectOption key={c} value={c}>{c}</NativeSelectOption>)}
                    </NativeSelect>
                  ) : (
                    <Input {...field} value={value} inputMode={r.kind === "number" ? "decimal" : "text"} autoComplete="off" enterKeyHint="next" maxLength={r.kind === "number" ? 14 : 200} aria-invalid={invalid} onChange={(e) => set(key, e.target.value)} className={cn(r.kind === "number" && "text-right font-medium tabular-nums")} />
                  )}
                  <span className="hidden text-sm text-muted-foreground md:block">{r.unit}</span>
                  <span className="hidden text-sm text-muted-foreground tabular-nums md:block">{rangeText(r)}</span>
                  <span id={`${key}-flag`} className="min-h-4">{invalid ? <span className="text-xs font-medium text-warning">Not a number</span> : <Flag flag={flag} />}</span>
                  <button type="button" aria-pressed={notDone} onClick={() => set(key, notDone ? "" : NOT_DONE)} className="press inline-flex min-h-11 cursor-pointer items-center justify-self-end rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:min-h-8">{notDone ? "Enter value" : "Not done"}</button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
      <div className="grid gap-4 p-4 md:px-5">
        <FormField label="Comment on the report" name="lab-comment"><Textarea ref={after} id="lab-comment" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} /></FormField>
        {revise && <FormField label="Why is it being revised?" name="revise-reason" hint="The old values are kept, and the print says Revised."><Input id="revise-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="h-9" /></FormField>}
        {error && <p role="alert" className="text-sm font-medium text-warning">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {revise ? <Button size="lg" disabled={pending} onClick={() => save(true)}>{pending ? "Saving" : "Save revised report"}</Button> : (
            <>
              <Button size="lg" disabled={pending} onClick={() => save(true)}>{pending ? "Saving" : order.status === "resulted" ? "Save corrections" : "Send for verification"}</Button>
              {order.status === "collected" && <Button size="lg" variant="outline" disabled={pending || !dirty} onClick={() => save(false)}>Save for later</Button>}
            </>
          )}
          {onClose && <Button size="lg" variant="ghost" disabled={pending} onClick={onClose}>Close without saving</Button>}
          <p className="text-xs text-muted-foreground">{empty.length ? `${empty.length} still empty. ` : ""}Critical limits are checked when you save.</p>
        </div>
      </div>
    </div>
  );
}
