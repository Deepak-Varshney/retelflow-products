"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CircleCheck, Send, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { sendInvoice } from "@/actions/invoices";
import { checkOutStay, postStayNights, recordStayPayment } from "@/actions/stays";
import { RoomTag } from "@/components/hotel/room-tag";
import { ActionButton, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money, shortDate } from "@/lib/format";
import { LABELS, type CheckOutPreview, type Day, type Folio, type Id, type StayDetail } from "@/lib/types";
import { AddCharge, DiscountDialog, TakePayment } from "../two/folio-forms";
import { Line, LinkButton, Notice } from "./bits";
import { emptyPay, PayFields, payBody, payError, StickyBar } from "./parts";
import { guard, newKey, nights, plural, rupees } from "./util";

type May = { pay: boolean; refund: boolean; charge: boolean; post: boolean; discount: boolean };
type Due = { folio: Id; label: string; paise: number };

export function CheckOut({ stay, preview, businessDate, limitBps, may }: { stay: StayDetail; preview: CheckOutPreview; businessDate: Day; limitBps: number | null; may: May }) {
  const router = useRouter();
  const own = preview.folios.filter((f) => f.type !== "master");
  const groupBill = preview.isLastOfGroup ? (preview.folios.find((f) => f.type === "master") ?? stay.masterFolio) : null;
  const room = own.find((f) => f.type === "stay") ?? own[0];
  const others = own.filter((f) => f !== room);
  // duePaise already includes the nights still to post, which land on the room's first bill.
  const dues: Due[] = [
    ...(room ? [{ folio: room._id, label: others.length ? room.label : "the room bill", paise: preview.duePaise - others.reduce((n, f) => n + f.totals.balancePaise, 0) }] : []),
    ...others.map((f) => ({ folio: f._id, label: f.label, paise: f.totals.balancePaise })),
    ...(groupBill ? [{ folio: groupBill._id, label: "the group bill", paise: preview.masterDuePaise }] : []),
  ];
  const collect = dues.find((d) => d.paise > 0);
  const giveBack = dues.find((d) => d.paise < 0);
  const lateOnBill = own.some((f) => f.charges.some((c) => c.kind === "late_check_out" && c.status === "posted"));
  const offerLate = !lateOnBill && preview.lateCheckOut.feePaise > 0;
  const foreign = stay.foreignReports.length ? stay.occupants.filter((g) => g.nationality.trim().toLowerCase() !== "indian") : [];

  const [addLateFee, setAddLateFee] = useState(false);
  const [next, setNext] = useState<Record<Id, string>>({});
  const [error, setError] = useState("");
  const [saving, start] = useTransition();

  const finish = (withFee: boolean) => {
    setError("");
    start(async () => {
      const result = await guard(() => checkOutStay(stay._id, { addLateFee: withFee, nextDestinations: foreign.map((g) => ({ guest: g._id, text: (next[g._id] ?? "").trim() })).filter((d) => d.text) }));
      if (result.success) return void toast.success(`${stay.guest.name} has checked out`);
      setAddLateFee(false);
      setError(result.message ?? "Check-out was not finished. Try again.");
      router.refresh();
    });
  };

  const blocked = preview.openOrders.length > 0;

  return (
    <div>
      <header className="mb-4 flex items-center gap-4">
        <RoomTag number={stay.room.number} state={stay.room.state} out size="lg" className="text-[1.25rem]" />
        <div className="min-w-0">
          <h1 className="text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">Check out {stay.guest.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{shortDate(stay.checkIn)} to {shortDate(stay.checkOut)}, {stay.reservationNumber}</p>
          {businessDate < stay.checkOut && <p className="mt-1 text-sm text-warning">Leaving early. Booked until {shortDate(stay.checkOut)}.</p>}
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 gap-4">
          {blocked && <Notice icon={UtensilsCrossed} href="/orders">{plural(preview.openOrders.length, "order")} still open: {preview.openOrders.map((o) => o.number).join(", ")}. Deliver or cancel first.</Notice>}
          {own.map((f) => <Bill key={f._id} folio={f} upcoming={f === room ? preview.unpostedNights : []} businessDate={businessDate} limitBps={limitBps} stay={stay} may={may} billedToGroup={stay.billing === "master"} />)}
          {stay.billing === "master" && !preview.isLastOfGroup && <p className="text-sm text-muted-foreground">Room nights go on the group bill, which is settled when the last room leaves.</p>}
          {foreign.length > 0 && (
            <Panel title="Where to next">
              <p className="mb-3 text-sm text-muted-foreground">For the departure report of foreign guests.</p>
              <div className="grid gap-3 sm:grid-cols-2">{foreign.map((g) => <label key={g._id} className="grid gap-1.5 text-sm font-medium">{g.name}<Input value={next[g._id] ?? ""} onChange={(e) => setNext({ ...next, [g._id]: e.target.value })} placeholder="City or country" maxLength={200} className="h-9 font-normal" /></label>)}</div>
            </Panel>
          )}
        </div>

        <div className="grid gap-4 lg:sticky lg:top-20">
          {offerLate && (
            <Panel title="Late check-out">
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={addLateFee} disabled={saving} onCheckedChange={(on) => setAddLateFee(on === true)} /><span>Add {money(preview.lateCheckOut.feePaise)} and tax{preview.lateCheckOut.applies ? ". The guest is past check-out time." : ""}</span></label>
              {addLateFee && <p className="mt-1 text-xs text-muted-foreground">The fee goes on the bill first. Then you can take the payment.</p>}
            </Panel>
          )}
          {collect && !addLateFee ? (
            may.pay ? <Collect key={`${collect.folio}${collect.paise}`} stay={stay._id} due={collect} start={start} setError={setError} /> : <Panel title={`${money(collect.paise)} due`}><p className="text-sm text-muted-foreground">Your role cannot take payments. Ask the front desk or accounts.</p></Panel>
          ) : giveBack && !addLateFee && (
            <Panel title={`Return ${money(-giveBack.paise)}`}>
              <p className="mb-3 text-sm text-muted-foreground">More was paid on {giveBack.label} than it came to.</p>
              {preview.unpostedNights.length > 0 ? <p className="text-sm">Put the nights on the bill first, then record the refund.</p> : may.refund ? <TakePayment folio={{ _id: giveBack.folio, balancePaise: giveBack.paise }} kind="refund" trigger={<Button variant="outline" size="lg" className="h-11 w-full">Record the refund</Button>} /> : <p className="text-sm">A manager or accounts has to record the refund.</p>}
            </Panel>
          )}
        </div>
      </div>

      <StickyBar>
        {error && <p role="alert" className="px-1.5 pb-2 text-sm text-destructive">{error}</p>}
        {!addLateFee && !collect && !giveBack && <p className="flex items-center gap-2 px-1.5 pb-2 text-sm"><CircleCheck className="size-4 text-success" />Nothing is due</p>}
        {collect && !addLateFee ? (
          <Button type="submit" form="collect" size="lg" disabled={saving || !may.pay} className="h-12 w-full text-base">{saving ? "Saving" : `Take payment, ${money(collect.paise)} due`}</Button>
        ) : (
          <Button size="lg" disabled={saving || blocked || (Boolean(giveBack) && !addLateFee)} onClick={() => finish(addLateFee)} className="h-12 w-full text-base">{saving ? "Saving" : addLateFee ? "Add the late fee" : "Finish check-out"}</Button>
        )}
      </StickyBar>
    </div>
  );
}

function Collect({ stay, due, start, setError }: { stay: Id; due: Due; start: React.TransitionStartFunction; setError: (message: string) => void }) {
  const router = useRouter();
  const [pay, setPay] = useState(() => emptyPay(rupees(due.paise)));
  const key = useRef("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const problem = payError(pay);
    if (problem) return setError(problem);
    const body = payBody(pay);
    if (body.amountPaise > due.paise) return setError(`Only ${money(due.paise)} is due.`);
    setError("");
    key.current ||= newKey();
    start(async () => {
      const result = await guard(() => recordStayPayment(stay, due.folio, { clientKey: key.current, kind: "payment", ...body }));
      if (!result.success || !result.data) {
        setError(result.message ?? "The payment was not saved. Try again.");
        return router.refresh();
      }
      key.current = "";
      // A repeated key returns the first payment, so check that this is the one just typed.
      if (!result.data.payments.some((p) => p.status === "recorded" && p.method === body.method && p.amountPaise === body.amountPaise)) return setError("An earlier try had already gone through, so this one was not added. Check the bill.");
      toast.success(`${money(body.amountPaise)} received`);
    });
  };

  return (
    <form id="collect" onSubmit={submit}>
      <Panel title={<span className="tabular-nums">{money(due.paise)} due on {due.label}</span>}><PayFields value={pay} onChange={setPay} credit /></Panel>
    </form>
  );
}

function Bill({ folio, upcoming, businessDate, limitBps, stay, may, billedToGroup }: { folio: Folio; upcoming: CheckOutPreview["unpostedNights"]; businessDate: Day; limitBps: number | null; stay: StayDetail; may: May; billedToGroup: boolean }) {
  const charges = folio.charges.filter((c) => c.status === "posted");
  const payments = folio.payments.filter((p) => p.status === "recorded");
  const open = folio.status === "open";
  const row = "flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm lg:px-5";
  return (
    <Panel title={folio.label || LABELS[folio.type]} flush action={<Link href={`/folios/${folio._id}`} className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline lg:min-h-0">Split or correct</Link>}>
      <ul className="divide-y border-t">
        {charges.map((c) => <li key={c._id} className={row}><span className="min-w-0"><span className="block">{c.description}{c.qty > 1 && `, ${c.qty}`}</span><span className="text-xs text-muted-foreground">{shortDate(c.businessDate)}{c.discountPaise > 0 && `, ${money(c.discountPaise)} off`}</span></span><span className="shrink-0 tabular-nums">{money(c.totalPaise)}</span></li>)}
        {!charges.length && !upcoming.length && <li className={row}><span className="text-muted-foreground">No charges on this bill.</span></li>}
      </ul>
      {upcoming.length > 0 && (
        <div className="border-t bg-muted/60 px-4 py-3 lg:px-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">{nights(upcoming.length)} to add{billedToGroup && " to the group bill"}</p>
            {may.post && <ActionButton variant="outline" action={() => guard(() => postStayNights(stay._id))} successMessage="Nights are on the bill">Add now</ActionButton>}
          </div>
          {upcoming.map((n) => <Line key={n.date} muted label={`Room, ${shortDate(n.date)}`} value={money(n.totalPaise)} />)}
          <p className="mt-1 text-xs text-muted-foreground">Check-out adds these by itself. Add them now only to give a discount or split them.</p>
        </div>
      )}
      <div className="border-t px-4 py-3 lg:px-5">
        {folio.totals.discountPaise > 0 && <Line muted label="Discount" value={money(-folio.totals.discountPaise)} />}
        <Line muted label="Tax" value={money(folio.totals.cgstPaise + folio.totals.sgstPaise)} />
        {folio.totals.roundOffPaise !== 0 && <Line muted label="Round off" value={money(folio.totals.roundOffPaise)} />}
        <Line strong label="On the bill now" value={money(folio.totals.totalPaise)} />
        {payments.map((p) => <Line key={p._id} muted label={`${LABELS[p.kind]}, ${LABELS[p.method].toLowerCase()}, ${shortDate(p.businessDate)}`} value={p.kind === "refund" ? money(p.amountPaise) : money(-p.amountPaise)} />)}
        {open && (may.charge || may.discount) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {may.charge && <AddCharge folio={folio} businessDate={businessDate} trigger={<Button variant="outline" size="lg">Add a charge</Button>} />}
            {may.discount && charges.length > 0 && <DiscountDialog folio={folio} limitBps={limitBps} hasDiscount={folio.totals.discountPaise > 0} trigger={<Button variant="outline" size="lg">Discount</Button>} />}
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The end of the flow: print or send what was issued. */
export function CheckedOut({ stay, may }: { stay: StayDetail; may: { send: boolean; view: boolean } }) {
  const invoices = [...stay.folios, ...(stay.masterFolio ? [stay.masterFolio] : [])].filter((f) => f.invoice);
  return (
    <div className="mx-auto max-w-xl py-4 text-center lg:py-10">
      <RoomTag number={stay.room.number} state={stay.room.state} size="lg" className="tag-swing" />
      <h1 className="mt-5 text-2xl font-semibold">{stay.guest.name} has checked out</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Room {stay.room.number} is with housekeeping now.</p>
      <Panel className="mt-6 text-left" title={invoices.length ? "Invoices" : "No invoice"} flush>
        {invoices.length ? (
          <ul className="divide-y border-t">
            {invoices.map((f) => (
              <li key={f._id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm lg:px-5">
                <span className="min-w-0 flex-1 basis-40"><span className="block font-medium">{f.type === "master" ? "Group bill" : f.label}</span><span className="text-muted-foreground tabular-nums">{money(f.totalPaise)}</span></span>
                {may.send && <ActionButton variant="outline" size="lg" action={() => guard(() => sendInvoice(f.invoice!))} successMessage="Message saved. It goes out when WhatsApp is connected."><Send />Send</ActionButton>}
                {may.view ? <LinkButton href={`/invoices/${f.invoice}`} size="lg">View and print</LinkButton> : <StatusBadge status="issued" />}
              </li>
            ))}
          </ul>
        ) : <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">There was nothing to bill on this room.</p>}
      </Panel>
      <div className="mt-5 flex justify-center gap-2"><LinkButton href="/" variant="outline" size="lg">Back to today</LinkButton><LinkButton href={`/stays/${stay._id}`} variant="ghost" size="lg">Open the stay</LinkButton></div>
    </div>
  );
}
