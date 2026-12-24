"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightLeft, BedDouble, FilePlus2, Percent, Plus, ReceiptText, Split, X } from "lucide-react";
import { postNights, voidCharge } from "@/actions/folios";
import { issueInvoice } from "@/actions/invoices";
import { voidPayment } from "@/actions/payments";
import { ActionButton, ConfirmButton, EmptyState, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { date, dateTime, money, weekdayDate } from "@/lib/format";
import { LABELS, type Charge, type Folio, type Payment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PhoneBar, ReasonDialog } from "./controls";
import { AddCharge, BillToDialog, DiscountDialog, MoveDialog, NewBillDialog, SplitDialog, TakePayment, type FolioTarget } from "./folio-forms";
import { guard, nights, percent } from "./helpers";

export type FolioAccess = { add: boolean; edit: boolean; voidCharge: boolean; pay: boolean; refund: boolean; voidPayment: boolean; discount: boolean; invoice: boolean; viewInvoice: boolean };

const CHARGE_GRID = "lg:grid-cols-[1.25rem_minmax(0,1fr)_6.5rem_5.5rem_7rem]";

export function FolioView({ folio, targets, access, limitBps, businessDate }: { folio: Folio; targets: FolioTarget[]; access: FolioAccess; limitBps: number | null; businessDate: string | null }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [showVoid, setShowVoid] = useState(false);
  const open = folio.status === "open";
  const { totals, upcoming } = folio;
  const live = folio.charges.filter((c) => c.status === "posted").sort((a, b) => a.businessDate.localeCompare(b.businessDate) || a.createdAt.localeCompare(b.createdAt));
  const voided = folio.charges.length - live.length;
  const days = [...new Set(live.map((c) => c.businessDate))];
  const charges = live.filter((c) => picked.includes(c._id));
  const payments = folio.payments.filter((p) => p.status === "recorded" && picked.includes(p._id));
  const chosen = charges.length + payments.length;
  const selectable = open && (access.edit || access.voidCharge);
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const clear = () => setPicked([]);

  const due = totals.balancePaise;
  const booked = folio.stay?.status === "booked";
  const ahead = upcoming.nights > 0;
  const main =
    !open ? (
      folio.invoice && access.viewInvoice ? <Button size="lg" className="w-full" nativeButton={false} render={<Link href={`/invoices/${folio.invoice}`} />}><ReceiptText />View invoice</Button> : null
    ) : due > 0 && access.pay ? (
      <TakePayment folio={folio} trigger={<Button size="lg" className="w-full">Take payment</Button>} />
    ) : ahead && access.pay && due >= 0 ? (
      <TakePayment folio={folio} kind={booked ? "deposit" : "payment"} suggestPaise={upcoming.totalPaise} trigger={<Button size="lg" className="w-full">{booked ? "Take a deposit" : "Take advance payment"}</Button>} />
    ) : due < 0 && !ahead && access.refund ? (
      <TakePayment folio={folio} kind="refund" trigger={<Button size="lg" className="w-full">Return {money(-due)}</Button>} />
    ) : due === 0 && !ahead && live.length > 0 && access.invoice ? (
      <IssueInvoice folio={folio._id} />
    ) : null;

  const tools = chosen > 0 && (
    <>
      <span className="mr-auto min-w-0 text-sm font-medium"><span className="tabular-nums">{chosen}</span> selected{charges.length > 0 && <span className="ml-2 hidden text-muted-foreground tabular-nums sm:inline">{money(charges.reduce((sum, c) => sum + c.totalPaise, 0))}</span>}</span>
      {access.edit && targets.length > 0 && <MoveDialog folio={folio._id} chargeIds={charges.map((c) => c._id)} paymentIds={payments.map((p) => p._id)} targets={targets} onDone={clear} trigger={<Button variant="outline"><ArrowRightLeft />Move</Button>} />}
      {access.edit && targets.length > 0 && charges.length === 1 && !payments.length && charges[0].taxablePaise > 1 && <SplitDialog charge={charges[0]} targets={targets} onDone={clear} trigger={<Button variant="outline"><Split />Split</Button>} />}
      {access.voidCharge && charges.length === 1 && !payments.length && <ReasonDialog trigger={<Button variant="destructive">Void</Button>} title={`Void ${charges[0].description}?`} text={`${money(charges[0].totalPaise)} comes off this bill. The charge stays in the record with your name and reason.`} submitLabel="Void charge" successMessage="Charge voided" action={(reason) => voidCharge(charges[0]._id, reason)} onDone={clear} />}
      <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={clear}><X /></Button>
    </>
  );

  return (
    <div className="grid gap-4 pb-20 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:pb-0">
      <aside className="grid gap-4 lg:sticky lg:top-20 lg:order-last">
        <Summary folio={folio}>
          {main && <div className="hidden lg:block">{main}</div>}
          {open && (
            <div className="grid grid-cols-2 gap-2 lg:mt-2">
              {access.pay && due <= 0 && !ahead && <TakePayment folio={folio} kind={booked ? "deposit" : "payment"} trigger={<Button variant="outline">Take payment</Button>} />}
              {access.discount && live.length > 0 && <DiscountDialog folio={folio} limitBps={limitBps} hasDiscount={totals.discountPaise > 0} trigger={<Button variant="outline"><Percent />Discount</Button>} />}
              {access.refund && totals.paidPaise > 0 && !(due < 0 && !ahead) && <TakePayment folio={folio} kind="refund" trigger={<Button variant="outline">Return money</Button>} />}
              {access.edit && folio.stay?.status === "in_house" && ahead && <ActionButton variant="outline" successMessage="Nights before today are on the bill" action={() => guard(() => postNights(folio.stay!._id))}><BedDouble />Post nights</ActionButton>}
            </div>
          )}
        </Summary>
        <BillToCard folio={folio} editable={open && access.edit} />
      </aside>

      <div className="grid min-w-0 gap-4">
        <section className="rounded-xl border bg-card">
          <header className="flex min-h-14 flex-wrap items-center gap-2 px-4 py-2 lg:px-5">
            <h2 className="mr-auto text-[0.95rem] font-semibold">Charges</h2>
            {open && access.add && folio.stay && folio.type !== "master" && <NewBillDialog stay={folio.stay._id} trigger={<Button variant="ghost"><FilePlus2 />New bill</Button>} />}
            {open && access.add && <AddCharge folio={folio} businessDate={businessDate} trigger={<Button variant="outline"><Plus />Add charge</Button>} />}
          </header>
          {tools && <div className="sticky top-16 z-20 mx-3 mb-2 hidden items-center gap-2 rounded-lg border bg-accent py-1.5 pr-1.5 pl-3 text-accent-foreground lg:flex">{tools}</div>}
          {!live.length ? (
            <EmptyState icon={ReceiptText} title="Nothing on this bill yet" text={ahead ? `${nights(upcoming.nights)} will be added by night audit or at check-out.` : "Charges appear here as they are added."} />
          ) : (
            <>
              <div className={cn("hidden border-y bg-muted/50 px-5 py-2 text-xs text-muted-foreground lg:grid lg:gap-3", CHARGE_GRID)}>
                <span /><span>Charge</span><span className="text-right">Before tax</span><span className="text-right">GST</span><span className="text-right">Total</span>
              </div>
              {days.map((day) => (
                <div key={day}>
                  <div className="flex justify-between border-t px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground lg:border-t-0 lg:px-5"><span>{weekdayDate(day)}</span></div>
                  <ul>{live.filter((c) => c.businessDate === day).map((c) => <ChargeRow key={c._id} charge={c} group={folio.type === "master"} selectable={selectable && !c.invoice} picked={picked.includes(c._id)} onPick={() => toggle(c._id)} />)}</ul>
                </div>
              ))}
            </>
          )}
          {voided > 0 && (
            <div className="border-t px-4 py-2 lg:px-5">
              <button type="button" onClick={() => setShowVoid(!showVoid)} aria-expanded={showVoid} className="min-h-11 cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:underline lg:min-h-8">{showVoid ? "Hide" : "Show"} {voided} voided</button>
              {showVoid && <ul className="pb-2">{folio.charges.filter((c) => c.status === "void").map((c) => <li key={c._id} className="flex justify-between gap-3 py-1.5 text-sm text-muted-foreground"><span className="min-w-0"><span className="line-through">{c.description}</span>, {date(c.businessDate)}<span className="block text-xs">{c.voidReason}</span></span><span className="tabular-nums line-through">{money(c.totalPaise)}</span></li>)}</ul>}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-xl border bg-card">
          <h2 className="px-4 pt-4 pb-2 text-[0.95rem] font-semibold lg:px-5">Payments</h2>
          {!folio.payments.length ? <p className="px-4 pb-5 text-sm text-muted-foreground lg:px-5">Nothing received yet.</p> : <ul className="divide-y">{folio.payments.map((p) => <PaymentRow key={p._id} payment={p} canVoid={open && access.voidPayment} selectable={open && access.edit && targets.length > 0} picked={picked.includes(p._id)} onPick={() => toggle(p._id)} />)}</ul>}
        </section>
      </div>

      {chosen > 0 ? <PhoneBar className="gap-1.5 pl-3">{tools}</PhoneBar> : main && (
        <PhoneBar>
          <div className="min-w-0 flex-1 pl-1.5"><p className="text-xs text-muted-foreground">{due > 0 ? "Due now" : due < 0 ? "To return" : "Due now"}</p><p className="text-lg leading-tight font-semibold tabular-nums">{money(Math.abs(due))}</p></div>
          <div className="min-w-0 flex-1">{main}</div>
        </PhoneBar>
      )}
    </div>
  );
}

function IssueInvoice({ folio }: { folio: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      size="lg"
      className="w-full"
      variant="default"
      label="Issue invoice"
      title="Issue the invoice and close this bill?"
      text="Nothing can be added after this. A mistake is corrected with a credit note. For a guest in the house, check-out does this for you."
      successMessage="Invoice issued"
      action={async () => {
        const result = await guard(() => issueInvoice(folio));
        if (result.success && result.data?._id) router.push(`/invoices/${result.data._id}`);
        return result;
      }}
    />
  );
}

function Summary({ folio, children }: { folio: Folio; children: React.ReactNode }) {
  const { totals: t, upcoming } = folio;
  const due = t.balancePaise;
  const lines = [
    ["Charges", t.grossPaise],
    ...(t.discountPaise ? [["Discount", -t.discountPaise] as const] : []),
    ["CGST", t.cgstPaise],
    ["SGST", t.sgstPaise],
    ...(t.roundOffPaise ? [["Round off", t.roundOffPaise] as const] : []),
  ] as const;
  return (
    <section className="rounded-xl border bg-card p-4 lg:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">{due > 0 ? "Due now" : due < 0 ? "Paid ahead" : "Due now"}</p>
        <StatusBadge status={folio.status} tone={folio.status === "closed" ? "default" : due > 0 ? "warning" : "success"}>{folio.status === "closed" ? "Closed" : due > 0 ? "Payment due" : due < 0 ? "Credit" : "Settled"}</StatusBadge>
      </div>
      <p className={cn("mt-1 text-4xl leading-none font-semibold", due > 0 ? "text-foreground" : "text-success")}>{money(Math.abs(due))}</p>
      <dl className="mt-4 grid gap-1.5 border-t pt-3 text-sm">
        {lines.map(([name, value]) => <div key={name} className="flex justify-between gap-3 text-muted-foreground"><dt>{name}</dt><dd className="tabular-nums">{money(value)}</dd></div>)}
        <div className="flex justify-between gap-3 border-t pt-1.5 font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(t.totalPaise)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Paid</dt><dd className="tabular-nums">{money(t.paidPaise)}</dd></div>
      </dl>
      {upcoming.nights > 0 && (
        <p className="mt-3 rounded-lg bg-muted p-3 text-sm">
          {nights(upcoming.nights)} not billed yet, {money(upcoming.totalPaise)}.{" "}
          <span className="font-medium">{due + upcoming.totalPaise >= 0 ? `Expected at check-out ${money(due + upcoming.totalPaise)}.` : `${money(-(due + upcoming.totalPaise))} to return at check-out.`}</span>
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function BillToCard({ folio, editable }: { folio: Folio; editable: boolean }) {
  const b = folio.billTo;
  return (
    <section className="rounded-xl border bg-card p-4 text-sm lg:px-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[0.95rem] font-semibold">Bill to</h2>
        {editable && <BillToDialog folio={folio} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
      </div>
      <p className="mt-1 font-medium break-words">{b.company || b.name}</p>
      {b.company && <p className="text-muted-foreground">{b.name}</p>}
      {b.gstin && <p className="text-muted-foreground">GSTIN {b.gstin}</p>}
      {(b.address || b.stateName) && <p className="text-muted-foreground">{[b.address, b.stateName].filter(Boolean).join(", ")}</p>}
    </section>
  );
}

function ChargeRow({ charge: c, group, selectable, picked, onPick }: { charge: Charge; group: boolean; selectable: boolean; picked: boolean; onPick: () => void }) {
  const details = [
    group && c.roomNumber && `Room ${c.roomNumber}`,
    c.kind !== "room" && LABELS[c.kind],
    c.qty > 1 && `${c.qty} x ${money(c.unitPaise)}`,
    c.parts.length > 1 && c.parts.filter((p) => p.amountPaise).map((p) => `${p.label} ${money(p.amountPaise)}`).join(" + "),
    c.discountPaise > 0 && `less ${money(c.discountPaise)}`,
  ].filter(Boolean).join(", ");
  return (
    <li className={cn("transition-colors", picked && "bg-accent")}>
      <label className={cn("grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-3 px-4 py-2.5 lg:px-5", CHARGE_GRID, selectable && "cursor-pointer hover:bg-muted/60")}>
        {selectable ? <Checkbox checked={picked} onCheckedChange={onPick} aria-label={`Select ${c.description}`} className="mt-0.5" /> : <span />}
        <span className="min-w-0 text-sm">
          <span className="block font-medium">{c.description}</span>
          {details && <span className="block text-xs text-muted-foreground">{details}</span>}
          <span className="block text-xs text-muted-foreground lg:hidden">{money(c.taxablePaise)} + GST {percent(c.rateBps)}</span>
        </span>
        <span className="hidden text-right text-sm tabular-nums lg:block">{money(c.taxablePaise)}</span>
        <span className="hidden text-right text-sm tabular-nums lg:block">{money(c.cgstPaise + c.sgstPaise)}<span className="block text-xs text-muted-foreground">{percent(c.rateBps)}</span></span>
        <span className="text-right text-sm font-semibold tabular-nums">{money(c.totalPaise)}</span>
      </label>
    </li>
  );
}

function PaymentRow({ payment: p, canVoid, selectable, picked, onPick }: { payment: Payment; canVoid: boolean; selectable: boolean; picked: boolean; onPick: () => void }) {
  const gone = p.status === "void";
  return (
    <li className={cn("flex items-center gap-3 px-4 py-2.5 text-sm lg:px-5", picked && "bg-accent")}>
      {selectable && !gone && <Checkbox checked={picked} onCheckedChange={onPick} aria-label={`Select payment ${p.number}`} />}
      <div className={cn("min-w-0 flex-1", gone && "text-muted-foreground")}>
        <p className={cn("font-medium", gone && "line-through")}>{LABELS[p.kind]}, {p.method === "credit" ? `pay later${p.dueFrom ? ` by ${p.dueFrom}` : ""}` : LABELS[p.method]}</p>
        <p className="text-xs break-words text-muted-foreground">{[p.number, dateTime(p.createdAt), p.reference, p.createdBy?.name, gone && `Voided: ${p.voidReason}`].filter(Boolean).join(", ")}</p>
      </div>
      {p.method === "credit" && !gone && <StatusBadge status={p.clearedAt ? "cleared" : "not_received"} tone={p.clearedAt ? "success" : "warning"} />}
      <span className={cn("font-semibold tabular-nums", gone && "font-normal text-muted-foreground line-through")}>{p.kind === "refund" ? "-" : ""}{money(p.amountPaise)}</span>
      {canVoid && !gone && !p.clearedAt && <ReasonDialog trigger={<Button variant="ghost" size="sm">Void</Button>} title={`Void ${p.number}?`} text={`Use this only for a wrong entry. To give money back, use Return money. ${money(p.amountPaise)} will be taken off the payments.`} submitLabel="Void payment" successMessage="Payment voided" action={(reason) => voidPayment(p._id, reason)} />}
    </li>
  );
}
