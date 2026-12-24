"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSettings } from "@/actions/admin";
import { FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toPaise } from "@/lib/format";
import type { HotelSettings } from "@/lib/types";
import { AmountInput } from "./controls";
import { field, guard, rupees, toBps, WEEKDAYS } from "./helpers";

function Toggle({ name, label, hint, on, onChange, disabled }: { name: string; label: string; hint?: string; on: boolean; onChange?: (on: boolean) => void; disabled: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm">
      <span><span className="block font-medium">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <Switch name={name} defaultChecked={on} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

export function SettingsForm({ settings: s, editable }: { settings: HotelSettings; editable: boolean }) {
  const guest = s.guestPage;
  const [auto, setAuto] = useState(Boolean(s.autoAuditTime));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const early = toPaise(form.get("earlyCheckIn"));
    const late = toPaise(form.get("lateCheckOut"));
    const limit = toBps(form.get("deskDiscount"));
    setError("");
    if (early === null || late === null) return setError("Enter the early and late fees as amounts. 0 means no fee.");
    if (limit === null || limit > 10_000) return setError("Enter a discount limit from 0 to 100 percent.");
    const on = (name: string) => form.get(name) !== null;
    const next: HotelSettings = {
      legalName: field(form, "legalName"),
      invoicePrefix: field(form, "invoicePrefix").toUpperCase(),
      roundToRupee: on("roundToRupee"),
      checkInTime: field(form, "checkInTime"),
      checkOutTime: field(form, "checkOutTime"),
      weekendDays: form.getAll("weekendDays").map(Number),
      earlyCheckInPaise: early,
      lateCheckOutPaise: late,
      requireInspection: on("requireInspection"),
      deskDiscountMaxBps: limit,
      idRetentionDays: Number(form.get("idRetentionDays")),
      autoAuditTime: auto ? field(form, "autoAuditTime") : null,
      guestPage: { enabled: on("guestEnabled"), ordering: on("guestOrdering"), wifiName: field(form, "wifiName"), wifiPassword: field(form, "wifiCode"), upiId: field(form, "upiId"), houseRules: field(form, "houseRules"), breakfastTime: field(form, "breakfastTime") },
    };
    start(async () => {
      const result = await guard(() => saveSettings(next));
      if (!result.success) return setError(result.message ?? "Not saved. Try again.");
      setDirty(false);
      toast.success("Settings saved");
    });
  };

  return (
    <form onSubmit={submit} onChange={() => setDirty(true)}>
      <fieldset disabled={!editable} className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Stay times and fees">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Check-in from" name="checkInTime"><Input id="checkInTime" name="checkInTime" type="time" required defaultValue={s.checkInTime} className="h-9" /></FormField>
            <FormField label="Check-out by" name="checkOutTime"><Input id="checkOutTime" name="checkOutTime" type="time" required defaultValue={s.checkOutTime} className="h-9" /></FormField>
            <FormField label="Early check-in fee" name="earlyCheckIn" hint="Before tax. Staff decide each time."><AmountInput id="earlyCheckIn" required defaultValue={rupees(s.earlyCheckInPaise)} /></FormField>
            <FormField label="Late check-out fee" name="lateCheckOut" hint="Suggested an hour after check-out time."><AmountInput id="lateCheckOut" required defaultValue={rupees(s.lateCheckOutPaise)} /></FormField>
          </div>
          <div className="mt-4 grid gap-1.5">
            <p className="text-sm font-medium">Weekend price applies to the nights of</p>
            <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((d, i) => <label key={d} className="press flex h-11 min-w-12 cursor-pointer items-center justify-center rounded-lg border px-2.5 text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-default lg:h-9"><input type="checkbox" name="weekendDays" value={i} defaultChecked={s.weekendDays.includes(i)} className="sr-only" />{d}</label>)}</div>
          </div>
          <div className="mt-3"><Toggle name="requireInspection" label="Inspect before check-in" hint="A cleaned room is ready only after a housekeeping lead checks it." on={s.requireInspection} onChange={() => setDirty(true)} disabled={!editable} /></div>
        </Panel>

        <Panel title="Bills">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Legal name on invoices" name="legalName" hint="Empty uses the hotel name." className="sm:col-span-2"><Input id="legalName" name="legalName" maxLength={160} defaultValue={s.legalName} className="h-9" /></FormField>
            <FormField label="Invoice prefix" name="invoicePrefix" hint={`Numbers look like ${s.invoicePrefix}/2627/00001`}><Input id="invoicePrefix" name="invoicePrefix" required maxLength={4} pattern="[A-Za-z0-9]{1,4}" title="1 to 4 letters or digits" defaultValue={s.invoicePrefix} className="h-9 uppercase" /></FormField>
            <FormField label="Front desk discount limit, percent" name="deskDiscount" hint="Managers can go higher."><Input id="deskDiscount" name="deskDiscount" inputMode="decimal" required defaultValue={s.deskDiscountMaxBps / 100} className="h-9" /></FormField>
          </div>
          <div className="mt-3"><Toggle name="roundToRupee" label="Round the bill to a full rupee" on={s.roundToRupee} onChange={() => setDirty(true)} disabled={!editable} /></div>
        </Panel>

        <Panel title="Guest page">
          <p className="mb-2 text-sm text-muted-foreground">The private link a guest opens on their phone, without a login.</p>
          <Toggle name="guestEnabled" label="Guest page is on" on={guest.enabled} onChange={() => setDirty(true)} disabled={!editable} />
          <Toggle name="guestOrdering" label="Guests can order food from it" on={guest.ordering} onChange={() => setDirty(true)} disabled={!editable} />
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <FormField label="Wi-Fi name" name="wifiName"><Input id="wifiName" name="wifiName" maxLength={60} defaultValue={guest.wifiName} autoComplete="off" className="h-9" /></FormField>
            <FormField label="Wi-Fi password" name="wifiCode" hint="Shown to guests in the house only."><Input id="wifiCode" name="wifiCode" maxLength={60} defaultValue={guest.wifiPassword} autoComplete="off" className="h-9" /></FormField>
            <FormField label="UPI ID for payments" name="upiId"><Input id="upiId" name="upiId" maxLength={80} placeholder="hotel@bank" defaultValue={guest.upiId} autoComplete="off" className="h-9" /></FormField>
            <FormField label="Breakfast time" name="breakfastTime"><Input id="breakfastTime" name="breakfastTime" maxLength={60} placeholder="7:30 to 10:00 am" defaultValue={guest.breakfastTime} className="h-9" /></FormField>
            <FormField label="House rules" name="houseRules" className="sm:col-span-2"><Textarea id="houseRules" name="houseRules" rows={3} maxLength={1000} defaultValue={guest.houseRules} /></FormField>
          </div>
        </Panel>

        <Panel title="Night audit and ID records">
          <Toggle name="autoAudit" label="Run night audit automatically" hint="It waits and tells the manager when a departure or an order is still open." on={auto} onChange={(on) => { setAuto(on); setDirty(true); }} disabled={!editable} />
          {auto && <FormField label="Run after, on the next day" name="autoAuditTime" className="mt-3"><Input id="autoAuditTime" name="autoAuditTime" type="time" required defaultValue={s.autoAuditTime ?? "03:00"} className="h-9 w-40" /></FormField>}
          <FormField label="Keep guest ID numbers for, days" name="idRetentionDays" hint="Counted from the last check-out, then erased. The law asks for at least a year, so the lowest is 366." className="mt-4"><Input id="idRetentionDays" name="idRetentionDays" type="number" min={366} max={3650} required defaultValue={s.idRetentionDays} className="h-9 w-40" /></FormField>
        </Panel>
      </fieldset>
      {editable && (dirty || error) && (
        <div className="fixed inset-x-3 bottom-[calc(5.35rem+env(safe-area-inset-bottom))] z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-3 pl-4 shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-200 lg:sticky lg:inset-x-auto lg:bottom-4">
          <p role={error ? "alert" : "status"} className={error ? "min-w-0 flex-1 text-sm text-destructive" : "text-sm text-muted-foreground"}>{error || "You have unsaved changes"}</p>
          <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving" : "Save settings"}</Button>
        </div>
      )}
    </form>
  );
}
