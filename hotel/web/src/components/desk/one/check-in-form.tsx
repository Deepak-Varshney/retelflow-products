"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { IdCard, Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { checkInStay, type OccupantInput } from "@/actions/stays";
import { RoomTag } from "@/components/hotel/room-tag";
import { FormField, Panel, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money, shortDate } from "@/lib/format";
import { ID_TYPES, LABELS, VISIT_PURPOSES, type Guest, type IdType, type MoveOption, type StayDetail, type VisitPurpose } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Notice } from "./bits";
import { emptyPay, PayFields, payBody, payError, StickyBar } from "./parts";
import { RoomOptions } from "./stay-dialogs";
import { guard, newKey, nights, people } from "./util";

type Person = {
  key: string;
  saved: Guest | null;
  name: string;
  phone: string;
  email: string;
  nationality: string;
  gender: string;
  address: string;
  idType: IdType;
  idNumber: string;
  idExpiry: string;
  newId: boolean;
  oci: boolean;
  passportNumber: string;
  visaNumber: string;
  visaType: string;
  arrivedFrom: string;
  purpose: VisitPurpose;
  previousStay: string;
};

let serial = 0;
const blank = (saved: Guest | null, name = "", phone = ""): Person => ({
  key: saved?._id ?? `person-${++serial}`, saved, name: saved?.name ?? name, phone: saved?.phone ?? phone, email: saved?.email ?? "", nationality: saved?.nationality || "Indian", gender: saved?.gender ?? "", address: saved?.address ?? "",
  idType: "aadhaar", idNumber: "", idExpiry: "", newId: !saved?.identity, oci: false, passportNumber: "", visaNumber: "", visaType: "", arrivedFrom: "", purpose: "tourism", previousStay: "",
});
const isForeign = (p: Person) => p.oci || p.nationality.trim().toLowerCase() !== "indian";

function toOccupant(p: Person, mayId: boolean): OccupantInput {
  const t = (v: string) => v.trim();
  const foreign = isForeign(p);
  const identity = !mayId ? undefined : foreign ? { type: "passport" as const, number: t(p.passportNumber), ...(p.idExpiry && { expiry: p.idExpiry }), country: t(p.nationality) } : p.newId && t(p.idNumber) ? { type: p.idType, number: t(p.idNumber), ...(p.idExpiry && p.idType !== "aadhaar" && { expiry: p.idExpiry }) } : undefined;
  return {
    ...(p.saved && { guest: p.saved._id }),
    name: t(p.name),
    ...(t(p.phone) && { phone: t(p.phone) }),
    ...(t(p.email) && { email: t(p.email) }),
    nationality: t(p.nationality) || "Indian",
    ...(p.gender && { gender: p.gender }),
    ...(t(p.address) && { address: t(p.address) }),
    ...(identity && { identity }),
    ...(foreign && { foreign: { passportNumber: t(p.passportNumber), visaNumber: t(p.visaNumber), visaType: t(p.visaType), oci: p.oci, arrivedFrom: t(p.arrivedFrom), purpose: p.purpose, previousStay: t(p.previousStay), ...(t(p.phone) && { contactPhone: t(p.phone) }), ...(t(p.email) && { contactEmail: t(p.email) }) } }),
  };
}

export function CheckInForm({ stay, options, early, may }: { stay: StayDetail; options: MoveOption[]; early: { time: string; feePaise: number } | null; may: { deposit: boolean; identity: boolean; move: boolean } }) {
  const router = useRouter();
  const [folk, setFolk] = useState<Person[]>(() => (stay.occupants.length ? stay.occupants.map((g) => blank(g)) : [{ ...blank(null, stay.guest.name, stay.guest.phone), key: "main" }]));
  const [room, setRoom] = useState(stay.room);
  const [choosing, setChoosing] = useState(false);
  const [allowDirty, setAllowDirty] = useState(false);
  const [addEarlyFee, setAddEarlyFee] = useState(false);
  const [takeDeposit, setTakeDeposit] = useState(false);
  const [pay, setPay] = useState(emptyPay());
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [saving, start] = useTransition();
  const depositKey = useRef("");

  const head = stay.adults + stay.children;
  const taken = room.state.startsWith("occupied") || room.state === "blocked";
  const unclean = !taken && room.state !== "vacant_ready";
  const change = (key: string, patch: Partial<Person>) => setFolk((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (taken) return setError(`Room ${room.number} is ${room.state === "blocked" ? "blocked" : "still occupied"}. Choose another room.`);
    if (unclean && !allowDirty) return setError(`Room ${room.number} is not ready. Choose another room, or confirm that the guest will take it as it is.`);
    if (takeDeposit && payError(pay)) return setError(payError(pay));
    setError("");
    depositKey.current ||= newKey();
    start(async () => {
      const result = await guard(() =>
        checkInStay(stay._id, {
          occupants: folk.map((p) => toOccupant(p, may.identity)),
          ...(room._id !== stay.room._id && { room: room._id }),
          addEarlyFee,
          ...(unclean && allowDirty && { allowDirty: true }),
          ...(takeDeposit && { deposit: { clientKey: depositKey.current, ...payBody(pay) } }),
        }),
      );
      if (!result.success) return setError(result.message ?? "Check-in was not saved. Try again.");
      setDone(true);
      toast.success(`${folk[0].name} is in room ${room.number}`);
      router.push(`/stays/${stay._id}`);
    });
  };

  return (
    <form onSubmit={submit}>
      <header className="mb-4 flex items-center gap-4">
        <RoomTag number={room.number} state={room.state} out={done || room.state.startsWith("occupied")} size="lg" className="text-[1.25rem]" />
        <div className="min-w-0">
          <h1 className="text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">Check in {stay.guest.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{nights(stay.nights)}, leaves {shortDate(stay.checkOut)}, {people(stay)}</p>
          {stay.notes && <p className="mt-1 text-sm">{stay.notes}</p>}
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-4">
          {folk.map((p, i) => <PersonCard key={p.key} person={p} main={i === 0} mayId={may.identity} onChange={(patch) => change(p.key, patch)} onRemove={i > 0 ? () => setFolk((list) => list.filter((x) => x.key !== p.key)) : undefined} />)}
          {folk.length < Math.max(head, 1) && <Button type="button" variant="outline" size="lg" className="h-12 border-dashed" onClick={() => setFolk((list) => [...list, blank(null)])}><Plus />Add another guest, {folk.length} of {head} added</Button>}
        </div>

        <div className="grid gap-4">
          <Panel title="Room" action={may.move && <Button type="button" variant="outline" onClick={() => setChoosing(true)}>Change</Button>}>
            <div className="flex items-center gap-3 text-sm">
              <RoomTag number={room.number} state={room.state} size="sm" />
              <div><p className="font-medium">Room {room.number}</p><p className="text-muted-foreground">{LABELS[room.state]}</p></div>
            </div>
            {taken && <Notice icon={TriangleAlert} tone="danger" className="mt-3">{room.state === "blocked" ? "This room is blocked." : "The last guest has not checked out."} Choose another room.</Notice>}
            {unclean && (
              <div className="mt-3 grid gap-1">
                <Notice icon={TriangleAlert}>Housekeeping has not finished this room.</Notice>
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={allowDirty} onCheckedChange={(on) => setAllowDirty(on === true)} />Give the room as it is</label>
              </div>
            )}
          </Panel>
          {early && early.feePaise > 0 && (
            <Panel title="Early check-in">
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={addEarlyFee} onCheckedChange={(on) => setAddEarlyFee(on === true)} /><span>Add {money(early.feePaise)} and tax. Check-in starts at {early.time}.</span></label>
            </Panel>
          )}
          {may.deposit && (
            <Panel title="Payment now" action={<label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-9"><Checkbox checked={takeDeposit} onCheckedChange={(on) => { setTakeDeposit(on === true); if (on && !pay.amount && stay.balancePaise > 0) setPay({ ...pay, amount: String(stay.balancePaise / 100) }); }} />Take a deposit</label>}>
              {takeDeposit ? <PayFields value={pay} onChange={setPay} quick={[...(stay.nightPrices.length > 1 ? [{ label: "First night", paise: Math.min(stay.nightPrices[0].totalPaise, Math.max(0, stay.balancePaise)) }] : []), { label: "Full stay", paise: stay.balancePaise }]} /> : <p className="text-sm text-muted-foreground">{stay.balancePaise > 0 ? `${money(stay.balancePaise)} is due for the stay.` : "Nothing is due."}</p>}
            </Panel>
          )}
        </div>
      </div>

      <StickyBar>
        {error && <p role="alert" className="px-1.5 pb-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={saving || done} className="h-12 w-full text-base">{saving || done ? "Checking in" : `Check in to room ${room.number}`}</Button>
      </StickyBar>

      <ResponsiveDialog open={choosing} onOpenChange={setChoosing} title="Choose a room" description="Free for every night of this stay. The agreed price stays the same.">
        <div className="overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"><RoomOptions options={options} value={room._id} onPick={(o) => { setRoom(o.room); setAllowDirty(false); setError(""); setChoosing(false); }} /></div>
      </ResponsiveDialog>
    </form>
  );
}

function PersonCard({ person: p, main, mayId, onChange, onRemove }: { person: Person; main: boolean; mayId: boolean; onChange: (patch: Partial<Person>) => void; onRemove?: () => void }) {
  const foreign = isForeign(p);
  const text = (key: "name" | "phone" | "email" | "nationality" | "address" | "passportNumber" | "visaNumber" | "visaType" | "arrivedFrom" | "previousStay" | "idNumber", label: string, props: React.ComponentProps<typeof Input> = {}, className?: string) => (
    <FormField label={label} name={`${p.key}-${key}`} className={className}><Input id={`${p.key}-${key}`} value={p[key]} onChange={(e) => onChange({ [key]: e.target.value })} maxLength={120} autoComplete="off" {...props} className="h-9" /></FormField>
  );
  const expiry = <FormField label="Expiry (optional)" name={`${p.key}-expiry`}><Input id={`${p.key}-expiry`} type="date" value={p.idExpiry} onChange={(e) => onChange({ idExpiry: e.target.value })} className="h-9" /></FormField>;
  return (
    <Panel title={main ? "Main guest" : p.name || "Another guest"} action={onRemove && <Button type="button" variant="ghost" size="icon-lg" aria-label={`Remove ${p.name || "guest"}`} onClick={onRemove}><X /></Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {text("name", "Full name", { required: true })}
        {text("phone", main ? "Phone" : "Phone (optional)", { type: "tel", required: main, maxLength: 16 })}
        {text("nationality", "Nationality", { required: true, maxLength: 60 })}
        <FormField label="Gender" name={`${p.key}-gender`}>
          <NativeSelect id={`${p.key}-gender`} value={p.gender} onChange={(e) => onChange({ gender: e.target.value })} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Not given</NativeSelectOption><NativeSelectOption value="female">Female</NativeSelectOption><NativeSelectOption value="male">Male</NativeSelectOption><NativeSelectOption value="other">Other</NativeSelectOption>
          </NativeSelect>
        </FormField>
        {main && text("address", "Address", { maxLength: 300 }, "sm:col-span-2")}
      </div>
      <label className="mt-2 flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={p.oci} onCheckedChange={(on) => onChange({ oci: on === true })} />Holds an OCI card</label>

      {!mayId && !foreign ? null : foreign ? (
        <div className={cn("mt-2 grid gap-3 border-t pt-4 sm:grid-cols-2")}>
          <p className="text-sm text-muted-foreground sm:col-span-2">Needed for the foreign guest report, due within 24 hours of arrival.</p>
          {text("passportNumber", "Passport number", { required: true, maxLength: 20, autoCapitalize: "characters" })}
          {expiry}
          {text("visaNumber", p.oci ? "OCI card number" : "Visa number", { required: true, maxLength: 30, autoCapitalize: "characters" })}
          {text("visaType", p.oci ? "Visa type (optional)" : "Visa type", { required: !p.oci, placeholder: "Tourist, e-Visa", maxLength: 40 })}
          {text("arrivedFrom", "Arrived in India from", { required: true, placeholder: "City and country" })}
          <FormField label="Purpose of visit" name={`${p.key}-purpose`}>
            <NativeSelect id={`${p.key}-purpose`} value={p.purpose} onChange={(e) => onChange({ purpose: e.target.value as VisitPurpose })} className="w-full [&>select]:h-9">{VISIT_PURPOSES.map((v) => <NativeSelectOption key={v} value={v}>{LABELS[v]}</NativeSelectOption>)}</NativeSelect>
          </FormField>
          {text("previousStay", "Last place stayed (optional)", { maxLength: 200 })}
          {text("email", "Email (optional)", { type: "email", maxLength: 160 })}
        </div>
      ) : (
        <div className="mt-2 border-t pt-4">
          {!p.newId && p.saved?.identity ? (
            <div className="flex items-center gap-3 text-sm"><IdCard className="size-5 shrink-0 text-success" /><p className="flex-1">{LABELS[p.saved.identity.type]} ending {p.saved.identity.last4} is on file</p><Button type="button" variant="outline" onClick={() => onChange({ newId: true })}>Replace</Button></div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={main ? "ID" : "ID (optional)"} name={`${p.key}-idType`}>
                <NativeSelect id={`${p.key}-idType`} value={p.idType} onChange={(e) => onChange({ idType: e.target.value as IdType })} className="w-full [&>select]:h-9">{ID_TYPES.map((t) => <NativeSelectOption key={t} value={t}>{LABELS[t]}</NativeSelectOption>)}</NativeSelect>
              </FormField>
              {text("idNumber", "ID number", { required: main, maxLength: 30, inputMode: p.idType === "aadhaar" ? "numeric" : undefined })}
              {p.idType === "aadhaar" ? <p className="text-xs text-muted-foreground sm:col-span-2">Only the last 4 digits are kept.</p> : expiry}
              {p.saved?.identity && <Button type="button" variant="ghost" className="w-fit" onClick={() => onChange({ newId: false, idNumber: "" })}>Keep the ID on file</Button>}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
