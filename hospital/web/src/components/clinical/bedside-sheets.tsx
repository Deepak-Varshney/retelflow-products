"use client";

import { useState } from "react";
import { ArrowLeftRight, NotebookPen, ReceiptIndianRupee } from "lucide-react";
import { toast } from "sonner";
import { addCharge, addNote, freeBeds, searchServices, transferBed, type FreeBed } from "@/actions/bedside";
import { FormField } from "@/components/kit/layout";
import { Picker, type PickerOption } from "@/components/kit/picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PatientBand } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAct, useUnsaved } from "./act";
import { ClinicalSheet } from "./sheet";
import { newKey } from "./util";

type Props = { patient: PatientBand; admission: string; className?: string };

/** Closing the sheet keeps the text, and the button says so. A note is final once saved. */
export function NoteSheet({ patient, admission, className }: Props) {
  const [open, setOpen] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [text, setText] = useState("");
  const { pending, error, setError, act } = useAct();
  useUnsaved(Boolean(text.trim()));
  const submit = () => {
    if (!text.trim()) return setError("Write the note first.");
    act(() => addNote(admission, requestKey, text.trim()), () => { toast.success(`Note saved for ${patient.name}`); setText(""); setRequestKey(""); setOpen(false); });
  };
  return (
    <>
      <Button variant="outline" size="lg" className={className} onClick={() => { setRequestKey((k) => k || newKey()); setOpen(true); }}><NotebookPen />{text.trim() ? "Unsaved note" : "Note"}</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Write a note" description="Saved with your name and the time. It cannot be changed later, only added to." patient={patient} error={error} pending={pending} submitLabel="Save note" onSubmit={submit}>
        <Textarea aria-label="Note" autoFocus rows={6} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className="min-h-40 leading-relaxed" />
      </ClinicalSheet>
    </>
  );
}

const findServices = async (q: string): Promise<PickerOption[]> => ((await searchServices(q)).data?.items ?? []).map((s) => ({ value: s._id, label: s.name, hint: s.code }));

export function ChargeSheet({ patient, admission, className }: Props) {
  const [open, setOpen] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [service, setService] = useState<PickerOption | null>(null);
  const [qty, setQty] = useState(1);
  const { pending, error, setError, act } = useAct();
  const submit = () => {
    if (!service) return setError("Choose the service.");
    act(() => addCharge({ requestKey, patient: patient._id, admission, service: service.value, qty }), (charge) => { toast.success(`${charge.name} added to the bill`); setService(null); setQty(1); setRequestKey(""); setOpen(false); });
  };
  const step = (by: number) => setQty(Math.min(99, Math.max(1, qty + by)));
  return (
    <>
      <Button variant="outline" size="lg" className={className} onClick={() => { setRequestKey((k) => k || newKey()); setOpen(true); }}><ReceiptIndianRupee />Charge</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Add to the bill" description="A service from the price list. The price is added by the system." patient={patient} error={error} pending={pending} submitLabel="Add to bill" onSubmit={submit}>
        <FormField label="Service" name="service"><Picker name="service" search={findServices} placeholder="Search dressing, nebuliser" defaultOption={service ?? undefined} onPick={(o) => { setService(o); setError(""); }} /></FormField>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">How many</span>
          <div className="flex items-center gap-2"><Button type="button" variant="outline" className="size-12 text-xl" aria-label="One less" onClick={() => step(-1)}>-</Button><Input aria-label="How many" inputMode="numeric" value={qty} onChange={(e) => setQty(Math.min(99, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))} className="h-12 w-16 text-center text-lg font-bold tabular-nums" /><Button type="button" variant="outline" className="size-12 text-xl" aria-label="One more" onClick={() => step(1)}>+</Button></div>
        </div>
      </ClinicalSheet>
    </>
  );
}

export function TransferSheet({ patient, admission, className }: Props) {
  const [open, setOpen] = useState(false);
  const [beds, setBeds] = useState<FreeBed[] | null>(null);
  const [bed, setBed] = useState("");
  const [reason, setReason] = useState("");
  const { pending, error, setError, act } = useAct();
  const load = () => act(freeBeds, setBeds);
  const submit = () => {
    if (!bed) return setError("Choose a free bed.");
    if (reason.trim().length < 3) return setError("Write a short reason.");
    act(() => transferBed(admission, bed, reason.trim()), (a) => { toast.success(`${patient.name} moved to ${a.ward.name}, bed ${a.bed.label}`); setBed(""); setReason(""); setOpen(false); }).then((r) => {
      // The bed may have gone while the sheet was open.
      if (r && !r.success && /no longer free/i.test(r.message ?? "")) { setBed(""); freeBeds().then((next) => next.data && setBeds(next.data), () => undefined); }
    });
  };
  const wards = [...new Set((beds ?? []).map((b) => b.ward))];
  return (
    <>
      <Button variant="outline" size="lg" className={className} onClick={() => { setOpen(true); setBeds(null); setBed(""); load(); }}><ArrowLeftRight />Move bed</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Move to another bed" patient={patient} error={error} pending={pending && beds !== null} disabled={!beds?.length} submitLabel="Move patient" onSubmit={submit}>
        {!beds && !error && <p className="text-sm text-muted-foreground">Finding free beds</p>}
        {!beds && error && <Button type="button" variant="outline" size="lg" onClick={load}>Try again</Button>}
        {beds?.length === 0 && <p className="text-sm">No bed is free right now.</p>}
        {wards.map((ward) => (
          <fieldset key={ward}>
            <legend className="mb-2 text-sm font-medium">{ward}</legend>
            <div className="flex flex-wrap gap-2">{beds!.filter((b) => b.ward === ward).map((b) => <button key={b._id} type="button" aria-pressed={bed === b._id} onClick={() => { setBed(b._id); setError(""); }} className={cn("press min-h-12 min-w-16 cursor-pointer rounded-lg border border-input px-3 font-display font-bold", bed === b._id && "border-primary bg-primary text-primary-foreground")}>{b.label}</button>)}</div>
          </fieldset>
        ))}
        {Boolean(beds?.length) && <FormField label="Reason" name="move-reason"><Input id="move-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="h-11" /></FormField>}
      </ClinicalSheet>
    </>
  );
}
