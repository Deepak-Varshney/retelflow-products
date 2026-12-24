"use client";

import { useState } from "react";
import { Pill } from "lucide-react";
import { toast } from "sonner";
import { orderMedicine } from "@/actions/bedside";
import { checkAllergies } from "@/actions/consult";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { todayIST } from "@/lib/format";
import { ROUTES, type AllergyWarning, type Patient, type Route } from "@/lib/types";
import { useAct, useUnsaved } from "./act";
import { AllergyWarnings, CHECK_LIMIT } from "./allergy-warnings";
import { MedicineSearch, type PickedMedicine } from "./medicine-search";
import { ClinicalSheet } from "./sheet";
import { clock, newKey, ROUTE_LABELS } from "./util";

const HOURS = ["06:00", "08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00", "22:00", "00:00"];
type Fields = { dose: string; route: Route | ""; times: string[]; asNeeded: boolean; startOn: string; endOn: string; instructions: string };
const blank = (): Fields => ({ dose: "", route: "", times: [], asNeeded: false, startOn: todayIST(), endOn: "", instructions: "" });

/** An inpatient medicine order. A recorded allergy that matches needs a reason before it can be saved. */
export function OrderMedicine({ patient, admission, onAskAllergies, className }: { patient: Patient; admission: string; onAskAllergies: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [medicine, setMedicine] = useState<PickedMedicine | null>(null);
  const [f, setF] = useState<Fields>(blank);
  const [custom, setCustom] = useState("");
  const [warnings, setWarnings] = useState<AllergyWarning[]>([]);
  const [reason, setReason] = useState("");
  const { pending, error, setError, act } = useAct();
  useUnsaved(medicine !== null);
  const put = (part: Partial<Fields>) => { setF({ ...f, ...part }); setError(""); };
  const pick = (next: PickedMedicine | null) => { setMedicine(next); setWarnings([]); setReason(""); setError(""); };
  const name = medicine ? [medicine.name, medicine.strength].filter(Boolean).join(" ") : "";
  const addTime = (time: string) => time && put({ times: f.times.includes(time) ? f.times.filter((t) => t !== time) : [...f.times, time].sort() });

  const submit = async () => {
    if (!medicine) return;
    const { route } = f;
    if (!f.dose.trim()) return setError("Enter the dose.");
    if (!route) return setError("Choose how it is given.");
    if (!f.asNeeded && !f.times.length) return setError("Choose the times, or mark it as given when needed.");
    if (f.endOn && f.endOn < f.startOn) return setError("The last day is before the first day.");
    if (warnings.length && reason.trim().length < 3) return setError("Write your reason for going ahead with the allergy warning.");
    if (!warnings.length) {
      let found: AllergyWarning[] = [];
      const check = await act(() => checkAllergies(patient._id, [{ medicine: medicine.medicine, name }]), (r) => { found = r.warnings; });
      if (!check?.success) return;
      if (found.length) {
        setWarnings(found);
        return;
      }
    }
    act(() => orderMedicine(admission, requestKey, { medicine: medicine.medicine, name, dose: f.dose.trim(), route, times: f.asNeeded ? [] : f.times, asNeeded: f.asNeeded, startOn: f.startOn, endOn: f.endOn || null, instructions: f.instructions.trim() }, warnings.length ? reason.trim() : undefined), (order) => {
      toast.success(`${order.name} ordered for ${patient.name}`);
      setRequestKey("");
      pick(null);
      setF(blank());
      setOpen(false);
    });
  };

  const start = () => {
    if (patient.allergyStatus === "not_asked") return onAskAllergies();
    setRequestKey((k) => k || newKey());
    setOpen(true);
  };

  return (
    <>
      <Button size="lg" className={className} onClick={start}><Pill />Medicine</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Order medicine" patient={patient} error={error} pending={pending} submitLabel={medicine ? (warnings.length ? "Order with this reason" : "Order") : undefined} onSubmit={submit}>
        {!medicine ? <MedicineSearch onPick={pick} /> : (
          <>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-raised py-2 pr-2 pl-4"><p className="min-w-0 font-display text-lg leading-tight font-bold break-words">{name}</p><Button type="button" variant="ghost" onClick={() => pick(null)}>Change</Button></div>
            {warnings.length > 0 && (
              <>
                <AllergyWarnings warnings={warnings} />
                <FormField label="Your reason for going ahead" name="order-reason" hint={CHECK_LIMIT}><Textarea id="order-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Dose" name="order-dose"><Input id="order-dose" value={f.dose} maxLength={80} onChange={(e) => put({ dose: e.target.value })} className="h-11" /></FormField>
              <FormField label="Given" name="order-route">
                <NativeSelect id="order-route" value={f.route} onChange={(e) => put({ route: e.target.value as Route })} className="w-full [&>select]:h-11"><NativeSelectOption value="">Choose</NativeSelectOption>{ROUTES.map((r) => <NativeSelectOption key={r} value={r}>{ROUTE_LABELS[r]}</NativeSelectOption>)}</NativeSelect>
              </FormField>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">Only when needed<Switch checked={f.asNeeded} onCheckedChange={(asNeeded) => put({ asNeeded })} /></label>
            {!f.asNeeded && (
              <div className="grid gap-2">
                <p className="text-sm font-medium">Times every day</p>
                <div role="group" aria-label="Times" className="flex flex-wrap gap-2">
                  {[...new Set([...HOURS, ...f.times])].map((t) => <button key={t} type="button" aria-pressed={f.times.includes(t)} onClick={() => addTime(t)} className="press min-h-11 cursor-pointer rounded-lg border border-input px-3 text-sm tabular-nums aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:font-medium aria-pressed:text-primary-foreground lg:min-h-9">{clock(t)}</button>)}
                </div>
                <div className="flex gap-2"><Input type="time" aria-label="Another time" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-11 w-36" /><Button type="button" variant="outline" size="lg" disabled={!custom || f.times.includes(custom)} onClick={() => { addTime(custom); setCustom(""); }}>Add time</Button></div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <FormField label="First day" name="order-start"><Input id="order-start" type="date" min={todayIST()} value={f.startOn} onChange={(e) => put({ startOn: e.target.value || todayIST() })} className="h-11" /></FormField>
              <FormField label="Last day, if known" name="order-end"><Input id="order-end" type="date" min={f.startOn} value={f.endOn} onChange={(e) => put({ endOn: e.target.value })} className="h-11" /></FormField>
            </div>
            <FormField label="Instructions for the nurse" name="order-note"><Input id="order-note" value={f.instructions} maxLength={300} onChange={(e) => put({ instructions: e.target.value })} className="h-11" /></FormField>
          </>
        )}
      </ClinicalSheet>
    </>
  );
}
