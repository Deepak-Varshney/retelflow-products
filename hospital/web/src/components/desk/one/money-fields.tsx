"use client";

import { useState } from "react";
import { giveRefund, makeFinalBill, type MoneyTarget, takePayment } from "@/actions/billing";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import type { Result } from "@/lib/base-types";
import { money, toPaise } from "@/lib/format";
import type { Payment, PaymentMode } from "@/lib/types";
import { Pills, ReasonField } from "./controls";
import { useKeyed } from "./keyed";
import { amount, AMOUNT_HELP, field, typed } from "./text";

export const MODES: { value: PaymentMode; label: string }[] = [{ value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "card", label: "Card" }, { value: "bank", label: "Bank" }];

export function MoneyFields({ suggested, label, required = true }: { suggested?: number; label: string; required?: boolean }) {
  const [mode, setMode] = useState<PaymentMode>("cash");
  return (
    <>
      <FormField label={label} name="amount"><Input id="amount" name="amount" inputMode="decimal" autoComplete="off" required={required} defaultValue={suggested ? typed(suggested) : ""} className="h-11 font-display text-lg font-semibold tabular-nums" /></FormField>
      <Pills name="mode" label="How" options={MODES} value={mode} onChange={setMode} />
      {mode !== "cash" && <FormField label="Reference" name="reference" hint="The UPI, card slip or bank reference number"><Input id="reference" name="reference" autoComplete="off" maxLength={80} className="h-9" /></FormField>}
    </>
  );
}

export const readMoney = (form: FormData) => ({ mode: field(form, "mode") as PaymentMode, amountPaise: toPaise(field(form, "amount")) ?? 0, reference: field(form, "reference") });

const refused = (message: string): Result<never> => ({ success: false, message });

/** Takes a payment on a bill, or a deposit on an admission. */
export function CollectMoney({ target, duePaise, title, trigger, onPaid }: { target: MoneyTarget; duePaise?: number; title: string; trigger: React.ReactElement; onPaid?: (payment: Payment) => void }) {
  const send = useKeyed();
  const deposit = "admission" in target;
  return (
    <FormDialog
      trigger={trigger}
      title={title}
      description={duePaise ? `${money(duePaise)} is due.` : undefined}
      submitLabel={deposit ? "Record deposit" : "Record payment"}
      successMessage={deposit ? "Deposit recorded" : "Payment recorded"}
      action={async (form) => {
        const input = readMoney(form);
        if (!input.amountPaise) return refused(AMOUNT_HELP);
        if (duePaise !== undefined && input.amountPaise > duePaise) return refused(`The amount is more than the ${money(duePaise)} due.`);
        const result = await send((key) => takePayment(target, input, key));
        if (result.success && result.data) onPaid?.(result.data);
        return result;
      }}
    >
      <MoneyFields suggested={duePaise} label={deposit ? "Deposit received" : "Amount received"} />
    </FormDialog>
  );
}

export function RefundMoney({ target, maxPaise, title, trigger }: { target: MoneyTarget; maxPaise: number; title: string; trigger: React.ReactElement }) {
  const send = useKeyed();
  return (
    <FormDialog
      trigger={trigger}
      title={title}
      description={`Up to ${money(maxPaise)} can be given back.`}
      submitLabel="Record refund"
      successMessage="Refund recorded"
      action={async (form) => {
        const input = readMoney(form);
        if (!input.amountPaise) return refused(AMOUNT_HELP);
        if (input.amountPaise > maxPaise) return refused(`Only ${money(maxPaise)} can be refunded.`);
        return send((key) => giveRefund(target, input, field(form, "reason"), key));
      }}
    >
      <MoneyFields suggested={maxPaise} label="Amount given back" />
      <ReasonField />
    </FormDialog>
  );
}

export function DiscountFields({ maxPct }: { maxPct: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Discount" name="discount" hint={`Above ${maxPct}% needs an admin.`}><Input id="discount" name="discount" inputMode="decimal" autoComplete="off" placeholder="0" className="h-9 tabular-nums" /></FormField>
      <FormField label="Reason for discount" name="discountReason"><Input id="discountReason" name="discountReason" autoComplete="off" maxLength={200} className="h-9" /></FormField>
    </div>
  );
}

export function FinalBill({ admission, totalPaise, depositPaise, maxPct, trigger }: { admission: string; totalPaise: number; depositPaise: number; maxPct: number; trigger: React.ReactElement }) {
  const send = useKeyed();
  const left = totalPaise - depositPaise;
  return (
    <FormDialog
      trigger={trigger}
      title="Make the final bill"
      description="Everything on the running bill is fixed and the deposit is used first. No charge can be added after this unless the bill is cancelled."
      submitLabel="Make final bill"
      successMessage="Final bill made"
      action={async (form) => {
        const discount = amount(field(form, "discount"));
        if (discount === null) return refused(AMOUNT_HELP);
        if (discount && !field(form, "discountReason")) return refused("Write a reason for the discount.");
        return send((key) => makeFinalBill(admission, discount, field(form, "discountReason"), key));
      }}
    >
      <dl className="grid gap-1.5 rounded-lg bg-muted px-3 py-2.5 text-sm tabular-nums">
        <div className="flex justify-between"><dt>Running total</dt><dd>{money(totalPaise)}</dd></div>
        <div className="flex justify-between"><dt>Deposit</dt><dd>{money(depositPaise)}</dd></div>
        <div className="flex justify-between font-semibold"><dt>{left < 0 ? "Deposit left over" : "To collect"}</dt><dd>{money(Math.abs(left))}</dd></div>
      </dl>
      <DiscountFields maxPct={maxPct} />
    </FormDialog>
  );
}
