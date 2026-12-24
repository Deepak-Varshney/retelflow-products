"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CircleCheck, Minus, Plus, RefreshCw, X } from "lucide-react";
import { createBill } from "@/actions/billing";
import { Wristband } from "@/components/clinical/wristband";
import { FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { date, label, money, toPaise } from "@/lib/format";
import type { Bill, PatientDesk, PaymentMode, Service } from "@/lib/types";
import { Notice, Pills, PrintPageButton } from "./controls";
import { chargeLine, estimate, serviceLine } from "./estimate";
import { useKeyed } from "./keyed";
import { CollectMoney, MODES } from "./money-fields";
import { PatientPicker, ServicePicker } from "./patient-picker";
import { amount, AMOUNT_HELP, typed } from "./text";

/** Opens the counter bill of the chosen patient, so the charges always come fresh from the server. */
export function ChooseBillPatient() {
  const router = useRouter();
  return (
    <Panel className="mx-auto max-w-xl">
      <label htmlFor="patient" className="mb-1.5 block text-sm font-medium">Who is paying?</label>
      <PatientPicker onPick={(p) => p && router.push(`/billing/new?patient=${p._id}`)} />
      <p className="mt-2 text-xs text-muted-foreground">Charges that are not billed yet are added for you. <Link href="/patients/new" className="text-brand hover:underline">Register a new patient</Link></p>
    </Panel>
  );
}

function BillDone({ bill: made, wanted, canPay }: { bill: Bill; wanted: number; canPay: boolean }) {
  const [bill, setBill] = useState(made);
  const due = Math.max(0, bill.balancePaise);
  const receipt = bill.payments.find((p) => p.status === "posted");
  const row = "flex justify-between gap-4";
  return (
    <Panel className="mx-auto max-w-xl">
      <div className="grid gap-4">
        <div role="status" className="flex items-center gap-3">
          <CircleCheck className="size-7 shrink-0 text-success" />
          <div className="min-w-0">
            <p className="font-display text-lg leading-tight font-semibold">Bill {bill.billNo} is made</p>
            <p className="truncate text-sm text-muted-foreground">{bill.customerName}</p>
          </div>
        </div>
        <dl className="grid gap-1.5 rounded-lg bg-muted px-3 py-2.5 text-sm tabular-nums">
          <div className={row}><dt>Total</dt><dd>{money(bill.totalPaise)}</dd></div>
          <div className={row}><dt>Received</dt><dd>{money(bill.paidPaise)}</dd></div>
          <div className={`${row} text-base font-semibold`}><dt>Still to collect</dt><dd>{money(due)}</dd></div>
        </dl>
        {wanted > 0 && bill.paidPaise === 0 && <Notice>The bill is saved, but the payment was not recorded. Collect it below.</Notice>}
        {due > 0 && canPay && <CollectMoney target={{ bill: bill._id }} duePaise={due} title={`Collect on ${bill.billNo}`} onPaid={(p) => setBill({ ...bill, paidPaise: bill.paidPaise + p.amountPaise, balancePaise: bill.balancePaise - p.amountPaise, payments: [...bill.payments, p] })} trigger={<Button variant="outline" size="lg">Collect {money(due)}</Button>} />}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <PrintPageButton path={`/print/bill/${bill._id}`} label="Bill, A4" />
          <PrintPageButton path={`/print/bill/${bill._id}?size=80`} label="Bill, 80mm" />
          {receipt && <PrintPageButton path={`/print/receipt/${receipt._id}`} label="Receipt" />}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/bills/${bill._id}`} />}>Open the bill</Button>
          <Button autoFocus size="lg" nativeButton={false} render={<Link href="/billing/new" />}>Next patient</Button>
        </div>
      </div>
    </Panel>
  );
}

type Added = { service: Service; qty: number };

/** Charges, services, discount and payment on one screen, sent as one request. */
export function CounterBill({ desk, taxed, maxPct, canPay }: { desk: PatientDesk; taxed: boolean; maxPct: number; canPay: boolean }) {
  const router = useRouter();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [added, setAdded] = useState<Added[]>([]);
  const [picks, setPicks] = useState(0);
  const [discount, setDiscount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [mode, setMode] = useState<PaymentMode | "later">(canPay ? "cash" : "later");
  const [paying, setPaying] = useState<string | null>(null);
  const [given, setGiven] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ bill: Bill; wanted: number }>();
  const [pending, begin] = useTransition();
  const send = useKeyed();

  const { patient } = desk;
  const stay = desk.admissions.find((a) => a.status !== "discharged");
  const charges = desk.openCharges.filter((c) => !c.admission);
  const chosen = charges.filter((c) => !skipped.includes(c._id));
  const discountPaise = amount(discount);
  const sums = estimate([...chosen.map(chargeLine), ...added.map((a) => serviceLine(a.service, a.qty, taxed))], discountPaise ?? 0);
  const payPaise = mode === "later" ? 0 : paying === null ? sums.totalPaise : (toPaise(paying) ?? 0);
  const change = (toPaise(given) ?? 0) - payPaise;
  const overLimit = Boolean(discountPaise) && (discountPaise ?? 0) * 100 > sums.subtotalPaise * maxPct;
  const nothing = !chosen.length && !added.length;

  if (done) return <BillDone bill={done.bill} wanted={done.wanted} canPay={canPay} />;

  const setQty = (id: string, qty: number) => setAdded((rows) => (qty < 1 ? rows.filter((a) => a.service._id !== id) : rows.map((a) => (a.service._id === id ? { ...a, qty: Math.min(qty, 999) } : a))));

  // A fresh search box after each pick, ready for the next service.
  const add = (service: Service) => {
    setAdded((rows) => (rows.some((a) => a.service._id === service._id) ? rows.map((a) => (a.service._id === service._id ? { ...a, qty: a.qty + 1 } : a)) : [...rows, { service, qty: 1 }]));
    setPicks((n) => n + 1);
    requestAnimationFrame(() => document.getElementById("service")?.focus());
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (nothing) return setError("Choose a charge or add a service first.");
    if (discountPaise === null) return setError(`Discount: ${AMOUNT_HELP}`);
    if (discountPaise > sums.subtotalPaise) return setError("The discount is more than the bill.");
    if (discountPaise && !discountReason.trim()) return setError("Write a reason for the discount.");
    if (mode !== "later" && paying !== null && toPaise(paying) === null) return setError(`Amount received: ${AMOUNT_HELP}`);
    if (payPaise > sums.totalPaise) return setError("The amount received is more than the bill. For cash, use the change field below it.");
    begin(async () => {
      const result = await send((key) =>
        createBill(
          {
            patient: patient._id,
            charges: chosen.map((c) => c._id),
            services: added.map((a) => ({ service: a.service._id, qty: a.qty })),
            discountPaise,
            discountReason: discountReason.trim(),
            ...(mode !== "later" && payPaise > 0 ? { payment: { mode, amountPaise: payPaise, reference: mode === "cash" ? "" : reference.trim() } } : {}),
          },
          key,
        ),
      );
      if (!result.success || !result.data) return setError(result.message ?? "Could not make the bill. Try again.");
      setDone({ bill: result.data, wanted: payPaise });
      window.scrollTo({ top: 0 });
    });
  };

  // Enter in a field must not take money. Ctrl and Enter does, or the button.
  const onKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter") return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    } else if ((event.target as HTMLElement).tagName === "INPUT") event.preventDefault();
  };

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="grid min-w-0 gap-4">
        <Wristband patient={patient} size="sm" />
        {stay && <Notice>This patient is admitted. Ward charges are on the <Link href={`/admissions/${stay._id}`} className="font-medium underline">running bill of {stay.ipdNo}</Link> and are not shown here.</Notice>}
        {desk.balancePaise > 0 && <Notice>{money(desk.balancePaise)} is still due on earlier bills. <Link href={`/patients/${patient._id}`} className="font-medium underline">See the bills</Link></Notice>}
        <Panel title="Charges to bill" flush action={<Button variant="ghost" size="sm" onClick={() => router.refresh()}><RefreshCw />Refresh</Button>}>
          {!charges.length && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">No open charges. Add a service below.</p>}
          <ul className="divide-y">
            {charges.map((c) => (
              <li key={c._id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-muted lg:min-h-10 lg:px-5">
                  <Checkbox checked={!skipped.includes(c._id)} onCheckedChange={(on) => setSkipped((ids) => (on ? ids.filter((id) => id !== c._id) : [...ids, c._id]))} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{c.name}{c.qty !== 1 && <span className="text-muted-foreground"> x {c.qty}</span>}</span>
                    <span className="block text-xs text-muted-foreground">{label(c.kind)}, {date(c.date)}{c.taxPaise ? `, with ${c.taxRate}% GST` : ""}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{money(c.totalPaise)}</span>
                </label>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Services">
          <div className="grid gap-3">
            <ServicePicker key={picks} onPick={add} />
            <ul className="divide-y empty:hidden">
              {added.map(({ service, qty }) => (
                <li key={service._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                  <span className="min-w-0 flex-1 basis-40"><span className="block">{service.name}</span><span className="block text-xs text-muted-foreground tabular-nums">{money(service.pricePaise)} each</span></span>
                  <span className="flex items-center gap-1">
                    <Button variant="outline" size="icon" aria-label={`One less ${service.name}`} onClick={() => setQty(service._id, qty - 1)}><Minus /></Button>
                    <span className="w-8 text-center tabular-nums" aria-live="polite">{qty}</span>
                    <Button variant="outline" size="icon" aria-label={`One more ${service.name}`} onClick={() => setQty(service._id, qty + 1)}><Plus /></Button>
                  </span>
                  <span className="w-20 text-right tabular-nums">{money(service.pricePaise * qty)}</span>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${service.name}`} onClick={() => setQty(service._id, 0)}><X /></Button>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>

      <Panel className="lg:sticky lg:top-20">
        <div className="grid gap-4">
          <dl className="grid gap-1.5 text-sm tabular-nums">
            <div className="flex justify-between"><dt className="text-muted-foreground">Charges and services</dt><dd>{money(sums.subtotalPaise)}</dd></div>
            {Boolean(discountPaise) && <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd>- {money(discountPaise)}</dd></div>}
            {sums.taxPaise > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">GST</dt><dd>{money(sums.taxPaise)}</dd></div>}
            <div className="flex items-baseline justify-between border-t pt-2"><dt className="font-medium">Total</dt><dd className="font-display text-3xl font-semibold">{money(sums.totalPaise)}</dd></div>
          </dl>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Discount" name="discount"><Input id="discount" inputMode="decimal" autoComplete="off" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="h-9 tabular-nums" /></FormField>
            <FormField label="Reason" name="discountReason"><Input id="discountReason" autoComplete="off" maxLength={200} disabled={!discount.trim()} value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} className="h-9" /></FormField>
          </div>
          {overLimit && <p className="text-xs text-warning">Above {maxPct}%. This needs a login that may approve discounts.</p>}
          {canPay && <Pills name="mode" label="Payment" options={[...MODES, { value: "later", label: "Pay later" }]} value={mode} onChange={setMode} />}
          {mode !== "later" && (
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Amount received" name="paying"><Input id="paying" inputMode="decimal" autoComplete="off" value={paying ?? typed(sums.totalPaise)} onChange={(e) => setPaying(e.target.value)} onBlur={() => paying !== null && !paying.trim() && setPaying(null)} className="h-9 font-semibold tabular-nums" /></FormField>
              {mode === "cash" ? (
                <FormField label="Cash handed over" name="given" hint={given && change >= 0 ? `Give back ${money(change)}` : given ? `${money(-change)} short` : "Optional, works out change"}><Input id="given" inputMode="decimal" autoComplete="off" value={given} onChange={(e) => setGiven(e.target.value)} className="h-9 tabular-nums" /></FormField>
              ) : (
                <FormField label="Reference" name="reference"><Input id="reference" autoComplete="off" maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} className="h-9" /></FormField>
              )}
            </div>
          )}
          {error && <Notice>{error}</Notice>}
          <Button type="submit" size="lg" disabled={pending || nothing} className="h-11 w-full text-base">{pending ? "Saving" : payPaise > 0 ? `Make bill, received ${money(payPaise)}` : "Make bill, pay later"}</Button>
          <p className="hidden text-center text-xs text-muted-foreground lg:block">Ctrl + Enter saves the bill</p>
        </div>
      </Panel>
    </form>
  );
}
