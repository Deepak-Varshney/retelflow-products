"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { addCharge, addFolio, discountFolio, moveItems, saveFolio, splitCharge } from "@/actions/folios";
import { clearCredit, takePayment } from "@/actions/payments";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";
import { money, time, toPaise } from "@/lib/format";
import { LABELS, MANUAL_CHARGE_KINDS, PAYMENT_METHODS, type Charge, type Folio, type ManualChargeKind, type Payment, type PaymentKind, type PaymentMethod } from "@/lib/types";
import { AmountInput, ChoiceTiles, MethodFields, useRepeatKey } from "./controls";
import { field, GST_STATES, GSTIN_PATTERN, guard, percent, rupees, toBps } from "./helpers";

const MONEY_METHODS = PAYMENT_METHODS.filter((m) => m !== "credit");
const bad = (message: string): Result => ({ success: false, message });
const balanceText = (paise: number) => (paise > 0 ? `${money(paise)} is still due.` : paise < 0 ? `${money(-paise)} is to be returned.` : "The bill is settled.");
/** The server answers a repeated key with the first record, so check that what came back is what was typed. */
const EARLIER = "An earlier try had already gone through, so this one was not added. Check the bill, then save again if you still need it.";

export function TakePayment({ folio, kind = "payment", suggestPaise, trigger }: { folio: Pick<Folio, "_id" | "balancePaise">; kind?: PaymentKind; suggestPaise?: number; trigger: React.ReactElement }) {
  const key = useRepeatKey();
  const router = useRouter();
  const refund = kind === "refund";
  const amount = suggestPaise ?? Math.max(0, refund ? -folio.balancePaise : folio.balancePaise);

  const save = async (form: FormData): Promise<Result> => {
    const amountPaise = toPaise(form.get("amount"));
    if (!amountPaise) return bad("Enter an amount.");
    const method = field(form, "method") as PaymentMethod;
    const result = await guard(() => takePayment(folio._id, { clientKey: key.take(), kind, method, amountPaise, reference: field(form, "reference"), dueFrom: field(form, "dueFrom") }));
    if (!result.success || !result.data) {
      router.refresh();
      return bad(result.message ?? "The payment was not saved. Try again.");
    }
    key.renew();
    if (!result.data.payments.some((p) => p.status === "recorded" && p.kind === kind && p.method === method && p.amountPaise === amountPaise)) return bad(EARLIER);
    return { success: true, message: `${refund ? "Refund" : LABELS[kind]} of ${money(amountPaise)} saved. ${balanceText(result.data.balancePaise)}` };
  };

  return (
    <FormDialog
      trigger={trigger}
      title={refund ? "Return money" : kind === "deposit" ? "Take a deposit" : "Take payment"}
      description={refund ? "Record money you have given back to the guest." : "Record money you have received."}
      action={save}
      submitLabel={refund ? "Save refund" : "Save payment"}
    >
      <FormField label="Amount" name="amount"><AmountInput required defaultValue={amount ? rupees(amount) : ""} className="h-12 text-lg font-semibold" /></FormField>
      <MethodFields methods={refund ? MONEY_METHODS : PAYMENT_METHODS} />
    </FormDialog>
  );
}

export function DiscountDialog({ folio, limitBps, hasDiscount, trigger }: { folio: Pick<Folio, "_id">; limitBps: number | null; hasDiscount: boolean; trigger: React.ReactElement }) {
  const [kind, setKind] = useState("percent");
  const [scope, setScope] = useState("room");

  const save = async (form: FormData): Promise<Result> => {
    const value = kind === "percent" ? toBps(form.get("value")) : toPaise(form.get("value"));
    if (value === null) return bad("Enter a number.");
    if (kind === "percent" && value > 10_000) return bad("A discount cannot be more than 100%.");
    if (kind === "percent" && limitBps !== null && value > limitBps) return bad(`Your role can give up to ${percent(limitBps)} off. Ask a manager.`);
    const result = await guard(() => discountFolio(folio._id, { kind: kind as "percent" | "amount", value, scope: scope as "room" | "all", reason: field(form, "reason") }));
    return result.success ? { success: true, message: value ? "Discount applied and tax worked out again" : "Discount removed" } : result;
  };

  return (
    <FormDialog
      trigger={trigger}
      title="Discount"
      description={`Taken off before tax.${hasDiscount ? " It replaces the discount already on this bill. Enter 0 to remove it." : ""}${limitBps !== null ? ` You can give up to ${percent(limitBps)}.` : ""}`}
      action={save}
      submitLabel="Apply"
    >
      <ChoiceTiles name="kind" value={kind} onChange={setKind} className="grid-cols-2" options={[{ value: "percent", label: "Percent" }, { value: "amount", label: "Rupees" }]} />
      <FormField label={kind === "percent" ? "Percent off" : "Amount off, before tax"} name="value">
        {kind === "percent" ? <Input key="percent" id="value" name="value" inputMode="decimal" required placeholder="10" className="h-9" /> : <AmountInput key="amount" id="value" required />}
      </FormField>
      <ChoiceTiles name="scope" value={scope} onChange={setScope} className="grid-cols-2" options={[{ value: "room", label: "Room charges only" }, { value: "all", label: "Whole bill" }]} />
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" required minLength={3} maxLength={200} placeholder="Returning guest" className="h-9" /></FormField>
    </FormDialog>
  );
}

const HINT: Record<ManualChargeKind, string> = { laundry: "3 shirts, wash and iron", transport: "Airport drop", minibar: "2 soft drinks", damage: "Broken lamp", other: "What was provided" };

function ChargeFields({ charges, businessDate }: { charges: Charge[]; businessDate: string | null }) {
  const [kind, setKind] = useState<string>("laundry");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const unitPaise = toPaise(unit);
  const same = charges.find((c) => c.status === "posted" && c.kind === kind && c.unitPaise === unitPaise && String(c.qty) === qty && (!businessDate || c.businessDate === businessDate));
  return (
    <>
      <ChoiceTiles name="kind" value={kind} onChange={setKind} options={MANUAL_CHARGE_KINDS.map((k) => ({ value: k, label: LABELS[k] }))} />
      <FormField label="Description" name="description"><Input id="description" name="description" required maxLength={120} placeholder={HINT[kind as ManualChargeKind]} autoComplete="off" className="h-9" /></FormField>
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <FormField label="Quantity" name="qty"><Input id="qty" name="qty" type="number" min={1} max={999} step={1} required value={qty} onChange={(e) => setQty(e.target.value)} className="h-9" /></FormField>
        <FormField label="Price each, before tax" name="unit"><AmountInput id="unit" required value={unit} onChange={(e) => setUnit(e.target.value)} /></FormField>
      </div>
      {unitPaise !== null && Number(qty) > 1 && <p className="text-sm text-muted-foreground">Total before tax: <span className="font-medium text-foreground tabular-nums">{money(unitPaise * Number(qty))}</span></p>}
      {same && (
        <p role="status" className="flex gap-2 rounded-lg bg-warning/14 p-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{LABELS[kind]} for the same amount was already added at {time(same.createdAt)}: {same.description}. Save only if this is a second one.</span>
        </p>
      )}
    </>
  );
}

export function AddCharge({ folio, businessDate, trigger }: { folio: Folio; businessDate: string | null; trigger: React.ReactElement }) {
  const key = useRepeatKey();
  const router = useRouter();
  const save = async (form: FormData): Promise<Result> => {
    const unitPaise = toPaise(form.get("unit"));
    if (!unitPaise) return bad("Enter a price.");
    const body = { kind: field(form, "kind") as ManualChargeKind, description: field(form, "description"), qty: Number(form.get("qty")), unitPaise };
    const result = await guard(() => addCharge(folio._id, { clientKey: key.take(), ...body }));
    if (!result.success || !result.data) {
      router.refresh();
      return bad(result.message ?? "The charge was not saved. Try again.");
    }
    key.renew();
    if (!result.data.charges.some((c) => c.kind === body.kind && c.unitPaise === unitPaise && c.qty === body.qty)) return bad(EARLIER);
    return { success: true, message: `Charge added. ${balanceText(result.data.balancePaise)}` };
  };
  return (
    <FormDialog trigger={trigger} title="Add a charge" description="Tax is added by the system. Food goes on the bill from the order screen." action={save} submitLabel="Add charge">
      <ChargeFields charges={folio.charges} businessDate={businessDate} />
    </FormDialog>
  );
}

export type FolioTarget = { _id: string; label: string };

function TargetSelect({ targets }: { targets: FolioTarget[] }) {
  return (
    <FormField label="To which bill" name="to">
      <NativeSelect id="to" name="to" required className="w-full [&>select]:h-9">
        {targets.map((t) => <NativeSelectOption key={t._id} value={t._id}>{t.label}</NativeSelectOption>)}
      </NativeSelect>
    </FormField>
  );
}

export function MoveDialog({ folio, chargeIds, paymentIds, targets, trigger, onDone }: { folio: string; chargeIds: string[]; paymentIds: string[]; targets: FolioTarget[]; trigger: React.ReactElement; onDone: () => void }) {
  const save = async (form: FormData) => {
    const result = await guard(() => moveItems(folio, { chargeIds, paymentIds, to: field(form, "to") }));
    if (result.success) onDone();
    return result.success ? { success: true, message: "Moved. Both bills were added up again." } : result;
  };
  const count = chargeIds.length + paymentIds.length;
  return <FormDialog trigger={trigger} title={`Move ${count} ${count === 1 ? "item" : "items"}`} action={save} submitLabel="Move"><TargetSelect targets={targets} /></FormDialog>;
}

export function SplitDialog({ charge, targets, trigger, onDone }: { charge: Charge; targets: FolioTarget[]; trigger: React.ReactElement; onDone: () => void }) {
  const save = async (form: FormData): Promise<Result> => {
    const amountPaise = toPaise(form.get("amount"));
    if (!amountPaise || amountPaise >= charge.taxablePaise) return bad(`Enter less than ${money(charge.taxablePaise)}. To send all of it, use Move.`);
    const result = await guard(() => splitCharge(charge._id, { amountPaise, to: field(form, "to") }));
    if (result.success) onDone();
    return result.success ? { success: true, message: "Charge split. Tax follows each part." } : result;
  };
  return (
    <FormDialog trigger={trigger} title="Split this charge" description={`${charge.description}: ${money(charge.taxablePaise)} before tax`} action={save} submitLabel="Split">
      <FormField label="Amount to send, before tax" name="amount"><AmountInput required defaultValue={rupees(Math.floor(charge.taxablePaise / 2))} /></FormField>
      <TargetSelect targets={targets} />
    </FormDialog>
  );
}

export function NewBillDialog({ stay, trigger }: { stay: string; trigger: React.ReactElement }) {
  return (
    <FormDialog
      trigger={trigger}
      title="New bill for this room"
      description="Use it to split the stay between two people, or a guest and a company. Then move charges to it."
      action={async (form) => {
        const result = await guard(() => addFolio(stay, { label: field(form, "label") }));
        return result.success ? { success: true, message: "Bill added. Select charges to move them." } : result;
      }}
      submitLabel="Add bill"
    >
      <FormField label="Name of the bill" name="label"><Input id="label" name="label" required maxLength={60} placeholder="Company bill" className="h-9" /></FormField>
    </FormDialog>
  );
}

export function BillToDialog({ folio, trigger }: { folio: Folio; trigger: React.ReactElement }) {
  return (
    <FormDialog
      trigger={trigger}
      title="Bill to"
      description="Printed on the invoice. A GSTIN is needed only for a company that claims input credit."
      action={async (form) => {
        const code = field(form, "stateCode");
        const gstin = field(form, "gstin").toUpperCase();
        if (gstin && code && gstin.slice(0, 2) !== code) return bad(`This GSTIN belongs to ${GST_STATES[gstin.slice(0, 2)] ?? "another state"}. Check the number or the state.`);
        const stateCode = gstin ? gstin.slice(0, 2) : code;
        const result = await guard(() => saveFolio(folio._id, { label: field(form, "label"), billTo: { name: field(form, "name"), company: field(form, "company"), gstin, address: field(form, "address"), stateCode, stateName: GST_STATES[stateCode] ?? "" } }));
        return result.success ? { success: true, message: "Billing details saved" } : result;
      }}
    >
      <FormField label="Name of this bill" name="label"><Input id="label" name="label" required maxLength={60} defaultValue={folio.label} className="h-9" /></FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Guest name" name="name"><Input id="name" name="name" required maxLength={120} defaultValue={folio.billTo.name} className="h-9" /></FormField>
        <FormField label="Company" name="company"><Input id="company" name="company" maxLength={160} defaultValue={folio.billTo.company} className="h-9" /></FormField>
        <FormField label="GSTIN" name="gstin" hint="15 characters"><Input id="gstin" name="gstin" maxLength={15} pattern={GSTIN_PATTERN} title="15 characters, such as 08ABCDE1234F1Z5" defaultValue={folio.billTo.gstin} autoCapitalize="characters" className="h-9 uppercase" /></FormField>
        <FormField label="State" name="stateCode">
          <NativeSelect id="stateCode" name="stateCode" defaultValue={folio.billTo.stateCode} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Choose a state</NativeSelectOption>
            {Object.entries(GST_STATES).map(([code, name]) => <NativeSelectOption key={code} value={code}>{name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="Address" name="address"><Textarea id="address" name="address" rows={2} maxLength={300} defaultValue={folio.billTo.address} /></FormField>
    </FormDialog>
  );
}

export function ClearCredit({ payment, trigger }: { payment: Payment; trigger: React.ReactElement }) {
  return (
    <FormDialog
      trigger={trigger}
      title={`Money received from ${payment.dueFrom || payment.guestName}`}
      description={`${money(payment.amountPaise)} for ${payment.guestName}, booking ${payment.reservationNumber}. It counts in today's collection.`}
      action={async (form) => {
        const result = await guard(() => clearCredit(payment._id, { method: field(form, "method") as Exclude<PaymentMethod, "credit">, reference: field(form, "reference") }));
        return result.success ? { success: true, message: `${money(payment.amountPaise)} marked as received` } : result;
      }}
      submitLabel="Mark as received"
    >
      <MethodFields methods={MONEY_METHODS} defaultMethod="bank" />
    </FormDialog>
  );
}
