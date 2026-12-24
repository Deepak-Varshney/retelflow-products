"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { updateReservation, findGuests } from "@/actions/reservations";
import { changeDates, changeRates, getMoveOptions, moveStay, shareGuestLink, updateStay, type StayInput } from "@/actions/stays";
import { RoomTag } from "@/components/hotel/room-tag";
import { ActionButton, ConfirmButton, FormDialog, FormField, Picker, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";
import { addDays, shortDate, toPaise } from "@/lib/format";
import { LABELS, SOURCES, type Day, type MoveOption, type RatePlan, type ReservationDetail, type StayDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AmountInput } from "../two/controls";
import { daysBetween, earlier, guard, later, nights } from "./util";

const bad = (message: string): Result => ({ success: false, message });
const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// ---------- Move ----------

/** Free rooms as tags, the same type first. Used by Move and by check-in. */
export function RoomOptions({ options, value, onPick }: { options: MoveOption[]; value: string; onPick: (option: MoveOption) => void }) {
  const types = [...new Map([...options].sort((a, b) => Number(b.sameType) - Number(a.sameType)).map((o) => [o.type._id, o.type])).values()];
  if (!options.length) return <p className="py-4 text-sm text-muted-foreground">No other room is free for all of these nights.</p>;
  return (
    <div className="grid gap-4">
      {types.map((type) => (
        <div key={type._id}>
          <p className="mb-2 text-sm text-muted-foreground">{type.name}</p>
          <div className="flex flex-wrap gap-2.5">
            {options.filter((o) => o.type._id === type._id).map((o) => (
              <button key={o.room._id} type="button" aria-pressed={value === o.room._id} onClick={() => onPick(o)} className={cn("press cursor-pointer rounded-xl p-1 ring-offset-2 ring-offset-popover", value === o.room._id && "bg-accent ring-2 ring-primary")}>
                <RoomTag number={o.room.number} state={o.room.state} size="sm" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MoveDialog({ stay, trigger }: { stay: StayDetail; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen} trigger={trigger} title={`Move from room ${stay.room.number}`} description={stay.roomLocked ? "The guest asked for this room." : stay.status === "in_house" ? "Nights already spent stay with the old room." : undefined}>
      <MoveForm stay={stay} onDone={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}

function MoveForm({ stay, onDone }: { stay: StayDetail; onDone: () => void }) {
  const [options, setOptions] = useState<MoveOption[] | null>(null);
  const [picked, setPicked] = useState<MoveOption | null>(null);
  const [reprice, setReprice] = useState(false);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();

  useEffect(() => {
    let current = true;
    void guard(() => getMoveOptions(stay._id)).then((result) => {
      if (!current) return;
      setOptions(result.data ?? []);
      if (!result.success) setError(result.message ?? "Free rooms could not be loaded.");
    });
    return () => {
      current = false;
    };
  }, [stay._id]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!picked) return setError("Choose a room.");
    const reason = field(new FormData(event.currentTarget), "reason");
    setError("");
    start(async () => {
      const result = await guard(() => moveStay(stay._id, { room: picked.room._id, reprice: !picked.sameType && reprice, ...(reason && { reason }) }));
      if (!result.success) return setError(result.message ?? "The guest was not moved. Try again.");
      toast.success(`Moved to room ${picked.room.number}`);
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-40 gap-4 overflow-y-auto px-5 pt-1 pb-5">
        {options ? <RoomOptions options={options} value={picked?.room._id ?? ""} onPick={(o) => { setPicked(o); setError(""); }} /> : <p className="text-sm text-muted-foreground">Looking for free rooms</p>}
        {picked && !picked.sameType && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={reprice} onCheckedChange={(on) => setReprice(on === true)} />Charge the {picked.type.name} price for nights not billed yet</label>}
        <FormField label="Reason (optional)" name="reason"><Input id="reason" name="reason" maxLength={200} placeholder="AC not cooling" autoComplete="off" className="h-9" /></FormField>
      </div>
      <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={saving || !picked} className="h-11 w-full">{saving ? "Moving" : picked ? `Move to ${picked.room.number}` : "Choose a room"}</Button>
      </div>
    </form>
  );
}

// ---------- Dates ----------

export function DatesDialog({ stay, businessDate, trigger }: { stay: StayDetail; businessDate: Day; trigger: React.ReactElement }) {
  const booked = stay.status === "booked";
  const [checkIn, setCheckIn] = useState(stay.checkIn);
  const [checkOut, setCheckOut] = useState(stay.checkOut);
  const least = later(addDays(checkIn, 1), booked ? "" : businessDate);
  const reset = () => {
    setCheckIn(stay.checkIn);
    setCheckOut(stay.checkOut);
  };
  const save = async () => {
    if (checkOut <= checkIn) return bad("Check-out must be after check-in.");
    const result = await guard(() => changeDates(stay._id, booked ? { checkIn, checkOut } : { checkOut }));
    return result.success ? { success: true, message: `Leaves ${shortDate(checkOut)}, ${nights(daysBetween(checkIn, checkOut))} in all` } : result;
  };
  return (
    <FormDialog trigger={trigger} title={booked ? "Change dates" : "Extend or shorten the stay"} description="New nights are charged at the current price." action={save} submitLabel="Save dates">
      {booked && <FormField label="Check-in" name="checkIn"><Input id="checkIn" type="date" required min={earlier(businessDate, stay.checkIn)} value={checkIn} onChange={(e) => { const next = e.target.value; if (!next) return; setCheckOut(addDays(next, Math.max(1, daysBetween(checkIn, checkOut)))); setCheckIn(next); }} className="h-9" /></FormField>}
      <FormField label="Check-out" name="checkOut" hint={checkOut > checkIn ? nights(daysBetween(checkIn, checkOut)) : undefined}><Input id="checkOut" type="date" required min={least} value={checkOut} onChange={(e) => e.target.value && setCheckOut(e.target.value)} className="h-9" /></FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="lg" disabled={addDays(checkOut, -1) < least} onClick={() => setCheckOut(addDays(checkOut, -1))}>One night less</Button>
        <Button type="button" variant="outline" size="lg" onClick={() => setCheckOut(addDays(checkOut, 1))}>One night more</Button>
        {(checkIn !== stay.checkIn || checkOut !== stay.checkOut) && <Button type="button" variant="ghost" size="lg" onClick={reset}>Reset</Button>}
      </div>
    </FormDialog>
  );
}

// ---------- Price ----------

export function RatesDialog({ stay, from, trigger }: { stay: StayDetail; from: Day; trigger: React.ReactElement }) {
  const last = addDays(stay.checkOut, -1);
  const save = async (form: FormData): Promise<Result> => {
    const nightlyPaise = toPaise(form.get("price"));
    if (nightlyPaise === null) return bad("Enter the price as an amount, such as 2500.");
    const [start, end] = [field(form, "from"), field(form, "to")];
    if (end < start) return bad("The last night cannot be before the first.");
    return guard(() => changeRates(stay._id, { from: start, to: end, nightlyPaise, includesTax: form.get("includesTax") === "on", reason: field(form, "reason") }));
  };
  return (
    <FormDialog trigger={trigger} title="Change the price" description="For nights that are not on the bill yet. It covers the room, extra guests and meals." action={save} successMessage="Price changed">
      <div className="grid grid-cols-2 gap-3">
        <FormField label="First night" name="from"><Input id="from" name="from" type="date" required min={from} max={last} defaultValue={from} className="h-9" /></FormField>
        <FormField label="Last night" name="to"><Input id="to" name="to" type="date" required min={from} max={last} defaultValue={last} className="h-9" /></FormField>
      </div>
      <FormField label="Price a night" name="price"><AmountInput id="price" required /></FormField>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox name="includesTax" defaultChecked />This price includes tax</label>
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" required minLength={3} maxLength={200} placeholder="Agreed on the phone" autoComplete="off" className="h-9" /></FormField>
    </FormDialog>
  );
}

// ---------- Details ----------

export function EditStayDialog({ stay, plans, trigger }: { stay: StayDetail; plans: RatePlan[]; trigger: React.ReactElement }) {
  const save = async (form: FormData) => {
    const body: StayInput = { eta: field(form, "eta"), notes: field(form, "notes"), roomLocked: form.get("roomLocked") === "on" };
    // Guests and plan change the price, so they go only when someone changed them.
    for (const key of ["adults", "children", "infants", "extraBeds"] as const) if (Number(form.get(key)) !== stay[key]) body[key] = Number(form.get(key));
    if (field(form, "ratePlan") && field(form, "ratePlan") !== stay.ratePlan._id) body.ratePlan = field(form, "ratePlan");
    return guard(() => updateStay(stay._id, body));
  };
  const count = (name: "adults" | "children" | "infants" | "extraBeds", label: string, min = 0) => (
    <FormField label={label} name={name}><Input id={name} name={name} type="number" inputMode="numeric" min={min} max={12} required defaultValue={stay[name]} className="h-9" /></FormField>
  );
  return (
    <FormDialog trigger={trigger} title="Edit the stay" description="Changing guests or the plan prices the remaining nights again." action={save}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{count("adults", "Adults", 1)}{count("children", "Children")}{count("infants", "Infants")}{count("extraBeds", "Extra beds")}</div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Plan" name="ratePlan">
          <NativeSelect id="ratePlan" name="ratePlan" defaultValue={stay.ratePlan._id} className="w-full [&>select]:h-9">
            {!plans.some((p) => p._id === stay.ratePlan._id) && <NativeSelectOption value={stay.ratePlan._id}>{stay.ratePlan.name}</NativeSelectOption>}
            {plans.map((p) => <NativeSelectOption key={p._id} value={p._id}>{p.name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormField label="Arrival time" name="eta"><Input id="eta" name="eta" defaultValue={stay.eta} maxLength={40} placeholder="18:30" autoComplete="off" className="h-9" /></FormField>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox name="roomLocked" defaultChecked={stay.roomLocked} />Guest asked for this room, warn before moving</label>
      <FormField label="Notes for staff" name="notes"><Textarea id="notes" name="notes" rows={3} maxLength={1000} defaultValue={stay.notes} /></FormField>
    </FormDialog>
  );
}

export function EditReservationDialog({ booking, mayFindGuests, trigger }: { booking: ReservationDetail; mayFindGuests: boolean; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={`Edit ${booking.number}`} action={(form) => guard(() => updateReservation(booking._id, form))}>
      {mayFindGuests && <FormField label="Booked by" name="guest"><Picker name="guest" search={findGuests} defaultOption={{ value: booking.guest._id, label: booking.guest.name, hint: booking.guest.phone }} required /></FormField>}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Group name" name="groupName"><Input id="groupName" name="groupName" maxLength={120} defaultValue={booking.groupName} className="h-9" /></FormField>
        <FormField label="Company or agent" name="company"><Input id="company" name="company" maxLength={160} defaultValue={booking.company} className="h-9" /></FormField>
        <FormField label="Source" name="source"><NativeSelect id="source" name="source" defaultValue={booking.source} className="w-full [&>select]:h-9">{SOURCES.map((s) => <NativeSelectOption key={s} value={s}>{LABELS[s]}</NativeSelectOption>)}</NativeSelect></FormField>
        <FormField label="Their booking number" name="sourceRef"><Input id="sourceRef" name="sourceRef" maxLength={60} defaultValue={booking.sourceRef} className="h-9" /></FormField>
      </div>
      <FormField label="Notes for staff" name="notes"><Textarea id="notes" name="notes" rows={3} maxLength={1000} defaultValue={booking.notes} /></FormField>
    </FormDialog>
  );
}

// ---------- Guest link ----------

export function GuestLink({ stay, editable }: { stay: StayDetail; editable: boolean }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(stay.guestUrl!);
      toast.success("Link copied");
    } catch {
      toast.error("Copying is blocked here. Press and hold the link to copy it.");
    }
  };
  if (!stay.guestUrl) return <p className="text-sm text-muted-foreground">The guest link is off for this stay.</p>;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">The guest sees the stay, sends requests and checks the bill here, without a login.</p>
      <p className="truncate rounded-lg bg-muted px-3 py-2.5 text-xs select-all">{stay.guestUrl}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="lg" onClick={copy}><Copy />Copy</Button>
        {stay.whatsappUrl && (
          <Button size="lg" variant="outline" nativeButton={false} render={<a href={stay.whatsappUrl} target="_blank" rel="noreferrer" />}><MessageCircle />WhatsApp</Button>
        )}
        {editable && <ActionButton variant="outline" size="lg" action={() => guard(() => shareGuestLink(stay._id, { send: true }))} successMessage="Added to outgoing messages">Send by the hotel</ActionButton>}
        {editable && <ConfirmButton variant="ghost" size="lg" label={<><RefreshCw />New link</>} confirmLabel="Make a new link" title="Make a new link?" text="The old link stops working at once." action={() => guard(() => shareGuestLink(stay._id, { reset: true }))} successMessage="New link ready" />}
      </div>
    </div>
  );
}
