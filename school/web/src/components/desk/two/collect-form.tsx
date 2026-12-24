"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ArrowRight, CircleCheck, Printer, TriangleAlert } from "lucide-react";
import { collectFee, type CollectOutcome, type PaymentInput } from "@/actions/desk-collect";
import { ConfirmButton, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, date, money, toPaise } from "@/lib/format";
import { PAYMENT_MODES, type FeeAccount, type PaymentMode, type Receipt } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newKey } from "./key";
import { readPending, subscribePending, writePending } from "./pending-payment";
import { printDocument } from "./print-document";
import { say } from "./shared";

const REFERENCE: Record<PaymentMode, string> = { cash: "", upi: "UTR number", card: "Approval code", cheque: "Cheque number and bank", bank_transfer: "Transaction number" };
const typed = (paise: number) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));

/** Mirrors the server: oldest due date first, late fee before the principal. */
function split(account: FeeAccount, amountPaise: number) {
  let left = amountPaise;
  return account.invoices
    .filter((i) => i.balancePaise > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .flatMap((i) => {
      const part = Math.min(left, i.balancePaise);
      left -= part;
      return part > 0 ? [{ _id: i._id, title: i.title, part, leaves: i.balancePaise - part }] : [];
    });
}

export function CollectForm({ account, today, paidOn }: { account: FeeAccount; today: string; paidOn: string }) {
  const student = account.student._id;
  const router = useRouter();
  const [amount, setAmount] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [repeatOk, setRepeatOk] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [pending, start] = useTransition();
  const [loading, load] = useTransition();
  const sending = useRef(false);
  const amountInput = useRef<HTMLInputElement>(null);
  const printButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const held = useSyncExternalStore(subscribePending, () => readPending(student), () => null);

  const value = amount ?? typed(account.balancePaise);
  const paise = toPaise(value) ?? 0;
  const parts = split(account, paise);
  const twin = account.receipts.find((r) => r.status === "posted" && r.amountPaise === paise && r.paidOn === paidOn);
  const owes = account.balancePaise > 0;

  useEffect(() => {
    if (receipt) printButton.current?.focus();
    else if (owes) amountInput.current?.select();
    else nextButton.current?.focus();
  }, [receipt, owes]);

  useEffect(() => {
    if (error && !pending) amountInput.current?.focus();
  }, [error, pending]);

  const next = () => router.push("/fees/collect");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sending.current) return;
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) router.push("/fees/collect");
      const wanted = e.altKey && PAYMENT_MODES[Number(e.code.replace("Digit", "")) - 1];
      if (wanted) {
        e.preventDefault();
        setMode(wanted);
        requestAnimationFrame(() => document.getElementById(wanted === "cash" ? "amount" : "reference")?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const send = (payment: PaymentInput) => {
    if (sending.current) return;
    sending.current = true;
    setError("");
    writePending(student, payment);
    start(async () => {
      let outcome: CollectOutcome = { state: "unknown" };
      try {
        outcome = await collectFee(payment);
      } catch {
        // The connection dropped. The payment stays held with its key.
      }
      sending.current = false;
      if (outcome.state === "unknown") return;
      writePending(student, null);
      if (outcome.state === "done") setReceipt(outcome.receipt);
      else setError(outcome.message);
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paise) return setError("Enter the amount received.");
    if (paise > account.balancePaise) return setError(`The amount is more than the ${money(account.balancePaise)} due.`);
    if (twin && !repeatOk) return setRepeatOk(true);
    send({ student, amountPaise: paise, mode, reference: reference.trim(), paidOn, idempotencyKey: newKey() });
  };

  if (receipt)
    return (
      <div className="p-4 lg:p-5">
        <div role="status" className="flex items-start gap-3">
          <CircleCheck className="mt-1 size-6 shrink-0 text-success" />
          <div>
            <p className="font-display text-2xl font-semibold tabular-nums">{money(receipt.amountPaise)} collected</p>
            <p className="mt-0.5 text-sm text-muted-foreground">Receipt {receipt.number}, {say(receipt.mode)}, from {receipt.student.name}</p>
            <p className="mt-2 text-sm">{receipt.balanceAfterPaise > 0 ? `${money(receipt.balanceAfterPaise)} is still due.` : "Nothing is due now."}</p>
          </div>
        </div>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <Button ref={printButton} variant="outline" size="lg" className="h-11" onClick={() => { printDocument(`/print/receipt/${receipt._id}`); nextButton.current?.focus(); }}><Printer />Print receipt</Button>
          <Button ref={nextButton} size="lg" className="h-11" onClick={next}>Next student<ArrowRight /></Button>
        </div>
        <p className="mt-3 hidden text-xs text-muted-foreground lg:block">Enter prints. Esc goes to the next student.</p>
      </div>
    );

  if (held && !pending) {
    const payment = JSON.parse(held) as PaymentInput;
    return (
      <div role="alert" className="p-4 lg:p-5">
        <div className="flex items-start gap-3">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" />
          <div>
            <p className="font-medium">We could not confirm the payment of {money(payment.amountPaise)}</p>
            <p className="mt-1 text-sm text-muted-foreground">The connection dropped before the answer came back. Check again to finish it. The student will not be charged twice.</p>
          </div>
        </div>
        <Button autoFocus size="lg" className="mt-5 h-11 w-full" onClick={() => send(payment)}>Check again</Button>
        <ConfirmButton
          variant="ghost"
          size="lg"
          className="mt-2 h-11 w-full"
          label="Discard this payment"
          title="Discard this payment?"
          text="Do this only if you returned the money and no receipt for it appears in the list."
          successMessage="Payment discarded"
          action={async () => { writePending(student, null); return { success: true }; }}
        />
      </div>
    );
  }

  if (!owes)
    return (
      <div className="p-4 lg:p-5">
        <p className="font-medium">Nothing is due</p>
        <p className="mt-1 text-sm text-muted-foreground">Every invoice for {account.student.name} is paid.</p>
        <Button ref={nextButton} size="lg" className="mt-5 h-11 w-full" onClick={next}>Next student<ArrowRight /></Button>
      </div>
    );

  return (
    // A held Enter key from the search box must not run on into a payment.
    <form onSubmit={submit} onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault(); }}>
      <fieldset disabled={pending || loading} className="grid gap-5 p-4 lg:p-5">
        <FormField label="Amount received" name="amount">
          <div className="relative">
            <span className="absolute top-1/2 left-3 -translate-y-1/2 font-display text-xl text-muted-foreground">₹</span>
            <Input ref={amountInput} id="amount" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => { setAmount(e.target.value); setRepeatOk(false); setError(""); }} className="h-14 pl-8 font-display text-2xl font-semibold tabular-nums md:text-2xl" />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => setAmount(typed(account.balancePaise))}>All {money(account.balancePaise)}</Button>
            {account.overduePaise > 0 && account.overduePaise < account.balancePaise && <Button type="button" variant="outline" size="sm" onClick={() => setAmount(typed(account.overduePaise))}>Overdue {money(account.overduePaise)}</Button>}
          </div>
        </FormField>

        <div>
          <p id="mode-label" className="mb-1.5 text-sm font-medium">Paid by</p>
          <div role="radiogroup" aria-labelledby="mode-label" className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5">
            {PAYMENT_MODES.map((m, i) => (
              <label key={m} title={`Alt+${i + 1}`} className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm leading-tight transition-colors has-checked:border-primary has-checked:bg-primary has-checked:font-medium has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                {say(m)}
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Received on" name="paidOn">
            <Input id="paidOn" type="date" max={today} min={addDays(today, -30)} value={paidOn} onChange={(e) => { const day = e.target.value; if (day) load(() => router.replace(`/fees/collect?student=${student}${day === today ? "" : `&on=${day}`}`, { scroll: false })); }} className="h-9" />
          </FormField>
          {mode !== "cash" && <FormField label={REFERENCE[mode]} name="reference"><Input id="reference" required maxLength={60} autoComplete="off" value={reference} onChange={(e) => setReference(e.target.value)} className="h-9" /></FormField>}
        </div>

        {parts.length > 0 && paise <= account.balancePaise && (
          <ul className="grid gap-1 border-l-2 border-[var(--rule)] pl-3 text-sm text-muted-foreground" aria-label="Where the money goes">
            {parts.map((p) => <li key={p._id} className="flex justify-between gap-3 tabular-nums"><span className="min-w-0 truncate">{p.title}{p.leaves > 0 ? `, leaves ${money(p.leaves)}` : ", cleared"}</span><span className="shrink-0">{money(p.part)}</span></li>)}
          </ul>
        )}

        <div>
          {repeatOk && twin && <p role="alert" className="mb-3 flex gap-2 text-sm text-warning"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{money(twin.amountPaise)} was already received on {date(twin.paidOn)}, receipt {twin.number}. Collect again only if this is a second payment.</p>}
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" className={cn("h-12 w-full text-base", pending && "opacity-70")}>{pending ? "Saving payment" : loading ? "Updating balance" : repeatOk ? `Yes, collect ${money(paise)} again` : `Collect ${money(paise)}`}</Button>
          <p className="mt-2 hidden text-xs text-muted-foreground lg:block">Enter collects. Alt+1 to 5 picks how it was paid. Esc goes to the next student.</p>
        </div>
      </fieldset>
    </form>
  );
}

export function ReprintButton({ id }: { id: string }) {
  return <Button variant="ghost" size="icon" aria-label="Print receipt" title="Print receipt" onClick={() => printDocument(`/print/receipt/${id}`)}><Printer /></Button>;
}

export function ClaimWarning({ account }: { account: FeeAccount }) {
  const claim = account.pendingClaims[0];
  if (!claim) return null;
  return (
    <p className="flex gap-2 border-b bg-warning/10 px-4 py-3 text-sm lg:px-5">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      <span>The family has already sent a UPI payment of {money(claim.amountPaise)}, UTR {claim.utr}. <Link href="/fees/claims" className="font-medium text-primary underline underline-offset-4">Check it first</Link></span>
    </p>
  );
}
