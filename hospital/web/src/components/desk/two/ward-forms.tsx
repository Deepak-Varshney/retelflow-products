"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addBeds, deleteBed, saveBed, saveWard } from "@/actions/setup";
import { FormDialog, FormField, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { WARD_TYPES, type Bed, type Ward } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { LoginOption } from "./doctor-form";
import { BED_LOOK, WARD_TYPE_TEXT } from "./ward-text";

const select = "w-full [&>select]:h-9";

/** `staff` is null when the person may not see logins; the nurses are then left alone. */
export function WardForm({ ward, staff, trigger }: { ward?: Ward; staff: LoginOption[] | null; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={ward ? ward.name : "Add a ward"} action={saveWard.bind(null, ward?._id ?? null)} submitLabel={ward ? "Save" : "Add ward"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={ward?.name} maxLength={80} required className="h-9" /></FormField>
        <FormField label="Type" name="type">
          <NativeSelect id="type" name="type" defaultValue={ward?.type ?? "general"} className={select}>{WARD_TYPES.map((t) => <NativeSelectOption key={t} value={t}>{WARD_TYPE_TEXT[t]}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="Floor" name="floor"><Input id="floor" name="floor" defaultValue={ward?.floor} maxLength={40} className="h-9" /></FormField>
        <FormField label="Rate for one day ₹" name="rate" hint="Patients already here keep the old rate"><Input id="rate" name="rate" inputMode="decimal" defaultValue={ward ? ward.ratePaise / 100 : ""} required className="h-9" /></FormField>
        {ward && (
          <FormField label="In use" name="active">
            <NativeSelect id="active" name="active" defaultValue={String(ward.active)} className={select}>
              <NativeSelectOption value="true">Yes</NativeSelectOption>
              <NativeSelectOption value="false">No</NativeSelectOption>
            </NativeSelect>
          </FormField>
        )}
      </div>
      {staff && (
        <fieldset>
          <input type="hidden" name="nursesShown" value="1" />
          <legend className="text-sm font-medium">Nurses</legend>
          <p className="mt-0.5 mb-2 text-xs text-muted-foreground">This ward opens first for them. They can still see every ward.</p>
          <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
            {staff.map((s) => (
              <li key={s._id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-muted lg:min-h-9">
                  <input type="checkbox" name="nurses" value={s._id} defaultChecked={ward?.nurses.some((n) => n._id === s._id)} className="size-4 accent-primary" />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{s.role}</span>
                </label>
              </li>
            ))}
            {!staff.length && <li className="px-3 py-3 text-sm text-muted-foreground">No logins yet. Add them under Staff and logins.</li>}
          </ul>
        </fieldset>
      )}
    </FormDialog>
  );
}

export function AddBeds({ ward, trigger }: { ward: Ward; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={`Add beds to ${ward.name}`} action={addBeds.bind(null, ward._id)} submitLabel="Add beds">
      <FormField label="Bed numbers" name="labels" hint="One bed, a list or a range: G1, G2 or G1-G8. Up to 50 at a time."><Input id="labels" name="labels" placeholder="G1-G8" autoComplete="off" required className="h-9" /></FormField>
    </FormDialog>
  );
}

/** A bed on the setup page. Opens to rename, note, block or remove it. */
export function BedChip({ bed, editable, removable }: { bed: Bed; editable: boolean; removable: boolean }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const look = BED_LOOK[bed.status];
  const chip = (
    <span className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm lg:min-h-9", look.box)}>
      <span className="font-semibold">{bed.label}</span><span className="text-xs">{look.text}</span>
    </span>
  );
  if (!editable) return chip;

  const run = (action: () => Promise<{ success: boolean; message?: string }>, done: string) =>
    start(async () => {
      setError("");
      const result = await action().catch(() => null);
      if (!result?.success) return setError(result?.message ?? "Could not save. Try again.");
      toast.success(done);
      setOpen(false);
    });

  return (
    <ResponsiveDialog trigger={<button type="button" className="press cursor-pointer rounded-lg">{chip}</button>} title={`Bed ${bed.label}`} description={bed.status === "occupied" ? "A patient is in this bed. Its status changes with the stay." : look.text} open={open} onOpenChange={(next) => { setOpen(next); setAsking(false); setError(""); }}>
      <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => saveBed(bed._id, form), "Bed saved"); }} className="grid gap-4 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <FormField label="Bed number" name="label"><Input id="label" name="label" defaultValue={bed.label} maxLength={20} required className="h-9" /></FormField>
        <FormField label="Note" name="note"><Input id="note" name="note" defaultValue={bed.note} placeholder="Why it is blocked, or what it needs" maxLength={200} className="h-9" /></FormField>
        {bed.status !== "occupied" && (
          <FormField label="Status" name="status">
            <NativeSelect id="status" name="status" defaultValue={bed.status} className={select}>
              <NativeSelectOption value={bed.status}>{look.text}</NativeSelectOption>
              {bed.status === "free" ? <NativeSelectOption value="blocked">Blocked</NativeSelectOption> : <NativeSelectOption value="free">Free</NativeSelectOption>}
            </NativeSelect>
          </FormField>
        )}
        {error && <p role="alert" className="text-sm font-medium text-warning">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {removable && bed.status === "free" ? (
            <Button size="lg" variant={asking ? "destructive" : "ghost"} disabled={pending} onClick={() => (asking ? run(() => deleteBed(bed._id), "Bed removed") : setAsking(true))}>{asking ? "Yes, remove it" : "Remove bed"}</Button>
          ) : <span />}
          <Button type="submit" size="lg" disabled={pending} className="min-w-28">{pending ? "Saving" : "Save"}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
