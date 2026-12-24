"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { addEnquiryNote, deleteEnquiry, setEnquiryStage, setFollowUp } from "@/actions/desk-enquiries";
import { ConfirmButton, FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addDays, shortDate } from "@/lib/format";
import type { EnquiryStage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ReasonButton } from "./client";
import { say } from "./fields";

/** The day of the next call, with the usual answers one tap away. */
export function NextCallField({ today, defaultValue }: { today: string; defaultValue: string }) {
  const [day, setDay] = useState(defaultValue);
  const quick = [{ label: "Tomorrow", value: addDays(today, 1) }, { label: "In 3 days", value: addDays(today, 3) }, { label: "Next week", value: addDays(today, 7) }, { label: "No call", value: "" }];
  return (
    <FormField label="Next follow-up" name="followUpOn">
      <Input id="followUpOn" name="followUpOn" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} className="h-9" />
      <div className="flex flex-wrap gap-1.5">
        {quick.map((q) => <Button key={q.label} type="button" variant={day === q.value ? "secondary" : "outline"} size="sm" onClick={() => setDay(q.value)}>{q.label}</Button>)}
      </div>
    </FormField>
  );
}

/** After a call: what was said and when to call again. */
export function FollowUpButton({ id, name, today }: { id: string; name: string; today: string }) {
  return (
    <FormDialog trigger={<Button><CalendarClock />Log call</Button>} title={`Call with ${name}`} action={(form) => addEnquiryNote(id, form)} submitLabel="Save call">
      <FormField label="What was said" name="text"><Textarea id="text" name="text" required maxLength={1000} rows={3} /></FormField>
      <NextCallField today={today} defaultValue={addDays(today, 3)} />
    </FormDialog>
  );
}

const PATH: EnquiryStage[] = ["new", "contacted", "visit", "applied", "offered"];

export function StagePath({ id, stage, editable }: { id: string; stage: EnquiryStage; editable: boolean }) {
  const [pending, start] = useTransition();
  const at = PATH.indexOf(stage);
  const move = (next: EnquiryStage) => start(async () => {
    const result = await setEnquiryStage(id, next);
    if (!result.success) toast.error(result.message ?? "Could not change the stage.");
  });
  return (
    <div className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <ol className="flex min-w-max gap-1 rounded-xl border bg-card p-1 lg:min-w-0">
        {PATH.map((s, i) => (
          <li key={s} className="flex-1">
            <button type="button" disabled={!editable || pending || s === stage || stage === "enrolled"} aria-current={s === stage ? "step" : undefined} onClick={() => move(s)} className={cn("press h-11 w-full cursor-pointer rounded-lg px-4 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent lg:h-9", i < at && "bg-brand-soft text-brand disabled:hover:bg-brand-soft", s === stage && "bg-primary font-medium text-primary-foreground disabled:hover:bg-primary")}>
              {say(s)}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function FollowUpDate({ id, value, today, editable }: { id: string; value: string | null; today: string; editable: boolean }) {
  const [pending, start] = useTransition();
  const save = (day: string | null) => start(async () => {
    const result = await setFollowUp(id, day);
    if (!result.success) toast.error(result.message ?? "Could not change the date.");
  });
  if (!editable) return <p className="font-medium">{value ? shortDate(value) : "Not set"}</p>;
  return (
    <div className="flex items-center gap-2">
      <Input key={value} type="date" aria-label="Next follow-up" defaultValue={value ?? ""} disabled={pending} onBlur={(e) => e.target.value !== (value ?? "") && save(e.target.value || null)} className={cn("h-9", value && value <= today && "border-(--marker) bg-(--marker)/15")} />
      {value && <Button variant="ghost" disabled={pending} onClick={() => save(null)}>Clear</Button>}
    </div>
  );
}

export function LostButton({ id }: { id: string }) {
  return <ReasonButton action={(reason) => setEnquiryStage(id, "lost", reason)} label="Mark as lost" title="Why was this enquiry lost?" text="The reason is counted in the admissions report." confirmLabel="Mark as lost" successMessage="Marked as lost" variant="ghost" />;
}

export function DeleteEnquiryButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label="Delete"
      variant="destructive"
      title="Delete this enquiry?"
      text="Its notes go too. Use this only for spam or a double entry."
      action={async () => {
        const result = await deleteEnquiry(id);
        if (result.success) router.replace("/enquiries");
        return result;
      }}
    />
  );
}
