"use client";

import { useState } from "react";
import { Check, ChevronDown, Clock, Eye, SquarePen } from "lucide-react";
import { markArrivalFiled, markDepartureFiled, saveForeignDetails } from "@/actions/foreign";
import { ConfirmButton, FormDialog, FormField, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { dateTime } from "@/lib/format";
import { LABELS, VISIT_PURPOSES, type ForeignReport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Age, CopyButton, RoomPlate } from "../bits";
import { useFullId } from "./identity";

function CopyRow({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-2 border-b py-0.5 last:border-b-0">
      <div className="min-w-0 flex-1"><dt className="text-xs text-muted-foreground">{label}</dt><dd className={cn("text-sm break-words", !value && "text-muted-foreground")}>{value || "Not given"}</dd></div>
      {children ?? (value && <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} />)}
    </div>
  );
}

function EditDetails({ report: r }: { report: ForeignReport }) {
  const input = (name: keyof ForeignReport & string, label: string, type = "text") => <FormField label={label} name={name}><Input id={name} name={name} type={type} defaultValue={String(r[name] ?? "")} maxLength={200} className="h-9" /></FormField>;
  return (
    <FormDialog wide trigger={<Button variant="outline" size="lg"><SquarePen />Edit</Button>} title={r.guest.name} description="Correct the details before you file." action={saveForeignDetails.bind(null, r._id)}>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("visaNumber", "Visa number")}
        {input("visaType", "Visa type")}
        {input("arrivedFrom", "Arrived from")}
        {input("previousStay", "Stayed before at")}
        <FormField label="Purpose of visit" name="purpose">
          <NativeSelect id="purpose" name="purpose" defaultValue={r.purpose} className="w-full [&>select]:h-9">{VISIT_PURPOSES.map((p) => <NativeSelectOption key={p} value={p}>{LABELS[p]}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        {input("nextDestination", "Going next to")}
        {input("contactPhone", "Phone in India", "tel")}
        {input("contactEmail", "Email", "email")}
        {input("remarks", "Remarks")}
      </div>
    </FormDialog>
  );
}

export function ForeignCard({ report: r, state, canUpdate }: { report: ForeignReport; state: "arrival" | "departure" | "filed"; canUpdate: boolean }) {
  const [open, setOpen] = useState(state !== "filed");
  const { full, pending, show } = useFullId(r.guest._id);
  const due = state === "arrival" ? r.arrivalDueAt : state === "departure" ? r.departureDueAt : null;

  return (
    <article className={cn("overflow-hidden rounded-xl border bg-card", r.overdue && state !== "filed" && "border-destructive/50")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left">
        <RoomPlate>{r.roomNumber}</RoomPlate>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{r.guest.name}</span>
          <span className="block text-sm text-muted-foreground">{r.guest.nationality}{r.oci && ", OCI card"}</span>
        </span>
        {due ? <span className={cn("flex shrink-0 items-center gap-1.5 text-sm font-medium", r.overdue ? "text-destructive" : "text-warning")}><Clock className="size-4" /><Age at={due} left /></span> : <StatusBadge status="done">Filed</StatusBadge>}
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t px-4">
          <dl className="gap-x-8 sm:columns-2 [&>div]:break-inside-avoid">
            <CopyRow label="Full name" value={r.guest.name} />
            <CopyRow label="Nationality" value={r.guest.nationality} />
            <CopyRow label="Passport" value={full?.number ?? (r.passportLast4 ? `Ends in ${r.passportLast4}` : "")}>
              {full ? <CopyButton value={full.number} label="Copy passport" /> : <Button variant="ghost" size="sm" disabled={pending} onClick={show}><Eye />{pending ? "Opening" : "Show"}</Button>}
            </CopyRow>
            <CopyRow label="Visa number" value={r.visaNumber} />
            <CopyRow label="Visa type" value={r.visaType} />
            <CopyRow label="Arrived from" value={r.arrivedFrom} />
            <CopyRow label="Arrived at the hotel" value={dateTime(r.arrivedAt)} />
            <CopyRow label="Purpose of visit" value={LABELS[r.purpose]} />
            <CopyRow label="Stayed before at" value={r.previousStay} />
            <CopyRow label="Phone in India" value={r.contactPhone} />
            <CopyRow label="Email" value={r.contactEmail} />
            {r.departedAt && <CopyRow label="Left the hotel" value={dateTime(r.departedAt)} />}
            {(r.departedAt || r.nextDestination) && <CopyRow label="Going next to" value={r.nextDestination} />}
            {r.arrivalReference && <CopyRow label="Arrival reference" value={r.arrivalReference} />}
            {r.remarks && <CopyRow label="Remarks" value={r.remarks} />}
          </dl>
          {canUpdate && (
            <div className="-mx-4 flex gap-2 border-t bg-muted/50 p-3">
              <EditDetails report={r} />
              {state === "arrival" && (
                <FormDialog trigger={<Button size="lg" className="flex-1"><Check />Mark as filed</Button>} title="Arrival filed" description={`${r.guest.name}, room ${r.roomNumber}`} action={markArrivalFiled.bind(null, r._id)} submitLabel="Mark as filed" successMessage="Arrival marked as filed">
                  <FormField label="Reference number" name="arrivalReference" hint="The portal shows it after you submit."><Input id="arrivalReference" name="arrivalReference" autoComplete="off" maxLength={60} required className="h-9" /></FormField>
                </FormDialog>
              )}
              {state === "departure" && <ConfirmButton variant="default" size="lg" className="flex-1" action={() => markDepartureFiled(r._id)} title="Departure filed on the portal?" text={`${r.guest.name}, room ${r.roomNumber}`} label={<><Check />Mark as filed</>} confirmLabel="Yes, filed" successMessage="Departure marked as filed" />}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
