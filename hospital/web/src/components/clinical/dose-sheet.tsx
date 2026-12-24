"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { recordDose } from "@/actions/bedside";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AdmissionRow, DoseSlot, DoseStatus } from "@/lib/types";
import { useAct, useUnsaved } from "./act";
import { Chips, ClinicalSheet } from "./sheet";
import { clock, clockIST, dayIST, momentIST, newKey, ROUTE_LABELS } from "./util";

const NOT_GIVEN = [{ value: "held", label: "Held" }, { value: "refused", label: "Patient refused" }, { value: "missed", label: "Missed" }] as const;
export type DoseTarget = { slot: DoseSlot; admission: AdmissionRow };
export const slotId = (slot: DoseSlot) => `${slot.order._id}:${slot.date}:${slot.time ?? "prn"}`;

/**
 * One dose, one patient. The band and the bed are the largest things on the sheet, and the button
 * names the patient, so pressing it is the identity check. It closes only when the server confirms.
 */
export function DoseSheet({ target, open, onOpenChange }: { target: DoseTarget | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  // A new target starts a new form, so nothing typed for one patient can reach another.
  return target ? <DoseForm key={`${slotId(target.slot)}:${target.slot.dose?._id ?? ""}`} {...target} open={open} onOpenChange={onOpenChange} /> : null;
}

function DoseForm({ slot, admission, open, onOpenChange }: DoseTarget & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [requestKey, setRequestKey] = useState(newKey);
  const [notGiven, setNotGiven] = useState(false);
  const [status, setStatus] = useState<Exclude<DoseStatus, "given"> | "">("");
  const [note, setNote] = useState("");
  const [at, setAt] = useState<{ day: string; time: string } | null>(null);
  const { pending, error, setError, act } = useAct();
  useUnsaved(Boolean(note.trim() || status));
  const { order } = slot;
  const { patient } = admission;

  const submit = () => {
    if (notGiven && !status) return setError("Choose why the dose was not given.");
    if (notGiven && !note.trim()) return setError("Write a short note on why it was not given.");
    const when = at ? momentIST(at.day, at.time) : new Date();
    if (Number.isNaN(when.getTime())) return setError("Enter the time.");
    if (when.getTime() > Date.now() + 60_000) return setError("The time cannot be in the future.");
    act(
      () => recordDose(order._id, order.admission, { requestKey, date: slot.date, ...(slot.time && { time: slot.time }), status: status && notGiven ? status : "given", givenAt: when.toISOString(), note: note.trim() }),
      (saved) => {
        // After a lost reply the server returns the first record, which may differ from what is on the sheet now.
        if (saved.status !== (notGiven ? status : "given")) toast.warning(`This dose was already recorded as ${saved.status}. Check it before changing anything.`, { duration: 10_000 });
        else toast.success(notGiven ? `Recorded as not given for ${patient.name}` : `${order.name} recorded for ${patient.name}`);
        setRequestKey(newKey());
        setNote("");
        setStatus("");
        setNotGiven(false);
        setAt(null);
        onOpenChange(false);
      },
    ).then((result) => {
      // Someone else may have recorded it. Show what is there now.
      if (result && !result.success && /already recorded/i.test(result.message ?? "")) router.refresh();
    });
  };

  return (
    <ClinicalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={notGiven ? "Dose not given" : "Check the band, then give"}
      patient={patient}
      meta={<span className="font-semibold">{admission.ward.name}, bed {admission.bed.label}</span>}
      error={error}
      pending={pending}
      submitLabel={notGiven ? "Record as not given" : `Given to ${patient.name}`}
      onSubmit={submit}
    >
      <div className="rounded-xl bg-raised p-4">
        <p className="font-display text-xl leading-tight font-bold break-words">{order.name}</p>
        <p className="mt-1.5 text-lg leading-snug font-semibold">{order.dose}, {ROUTE_LABELS[order.route].toLowerCase()}</p>
        <p className="mt-1 text-sm text-muted-foreground">{slot.time ? `Scheduled for ${clock(slot.time)}` : "When needed"}{slot.state === "overdue" && <span className="font-semibold text-destructive">, overdue</span>}</p>
        {order.instructions && <p className="mt-2 border-t border-input pt-2 text-sm">{order.instructions}</p>}
      </div>

      {notGiven && (
        <>
          <Chips label="Why it was not given" value={status} options={NOT_GIVEN} onChange={(value) => { setStatus(value); setError(""); }} />
          <FormField label="Note" name="dose-note"><Textarea id="dose-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
        </>
      )}

      {at ? (
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Date" name="dose-day"><Input id="dose-day" type="date" value={at.day} onChange={(e) => setAt({ ...at, day: e.target.value })} className="h-11" /></FormField>
          <FormField label="Time" name="dose-time"><Input id="dose-time" type="time" value={at.time} onChange={(e) => setAt({ ...at, time: e.target.value })} className="h-11" /></FormField>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => { setNotGiven(!notGiven); setError(""); }}>{notGiven ? "It was given" : "Not given"}</Button>
        <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => setAt(at ? null : { day: dayIST(new Date()), time: clockIST(new Date()) })}>{at ? "Use time now" : "Change time"}</Button>
      </div>
    </ClinicalSheet>
  );
}
