"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PackageOpen } from "lucide-react";
import { toast } from "sonner";
import { createSale, loadStock, loadWardOrders, type SaleInput } from "@/actions/pharmacy";
import { FormField, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money, time } from "@/lib/format";
import type { AdmissionRow, Batch, Medicine, MedicationOrder, PaymentMode } from "@/lib/types";
import { focusField, moveOnEnter, newKey } from "./keys";
import { MedicineSearch } from "./medicine-search";
import { PayModes } from "./pay-modes";
import { SaleCustomerPanel } from "./sale-customer";
import { SaleDone } from "./sale-done";
import { SaleLineHead, SaleLineRow } from "./sale-line";
import { checkLine, EMPTY_CUSTOMER, readRupees, type FinishedSale, type SaleCustomer, type SaleLineDraft, type SalePrefill, type WaitingPrescription } from "./sale-types";

type Props = { today: string; userId: string; prefill: SalePrefill | null; waiting: WaitingPrescription[]; canCollect: boolean };
type Draft = { requestKey: string; customer: SaleCustomer; lines: SaleLineDraft[]; mode: PaymentMode; received: string | null; reference: string };

export function SaleCounter(props: Props) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  return <Counter key={round} {...props} onNew={() => (props.prefill ? router.push("/pharmacy/sale") : setRound(round + 1))} />;
}

const orderNote = (o: MedicationOrder) => [o.dose, o.asNeeded ? "when needed" : o.times.join(", "), o.instructions].filter(Boolean).join(", ");

function Counter({ today, userId, prefill, waiting, canCollect, onNew }: Props & { onNew: () => void }) {
  const [customer, setCustomer] = useState<SaleCustomer>(prefill?.customer ?? EMPTY_CUSTOMER);
  const [lines, setLines] = useState<SaleLineDraft[]>(() => (prefill?.items ?? []).flatMap((item) => (item.medicine && item.medicine.schedule !== "X" ? [{ key: item.key, medicine: item.medicine, batches: item.batches, batch: "", units: "", discount: "", note: item.detail }] : [])));
  const [orders, setOrders] = useState<MedicationOrder[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<PaymentMode>("cash");
  /** Null follows the total. */
  const [received, setReceived] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [requestKey, setRequestKey] = useState(newKey);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [done, setDone] = useState<FinishedSale | null>(null);
  const busy = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const amount = useRef<HTMLInputElement>(null);
  const finishButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // A sale that was sent but never answered comes back with its own key, so sending it again cannot charge twice.
  const storeKey = `sale:${userId}:${customer.consultation || prefill?.customer.admission?._id || "counter"}`;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const draft = JSON.parse(sessionStorage.getItem(storeKey) ?? "null") as Draft | null;
        if (draft) {
          setCustomer(draft.customer);
          setLines(draft.lines);
          setMode(draft.mode);
          setReceived(draft.received);
          setReference(draft.reference);
          setRequestKey(draft.requestKey);
          setResumed(true);
          return;
        }
      } catch {
        sessionStorage.removeItem(storeKey);
      }
      if (window.matchMedia("(min-width: 1024px)").matches) focusField(root.current?.querySelector<HTMLElement>("[data-units]") ?? search.current);
    });
    return () => cancelAnimationFrame(frame);
    // Runs once: the key belongs to what the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checks = lines.map((line) => checkLine(line, today));
  const included = checks.filter((c) => c.included);
  const linesTotal = included.reduce((sum, c) => sum + c.totalPaise, 0);
  const priceKnown = lines.every((line, i) => !checks[i].included || Array.isArray(line.batches));
  const inpatient = customer.kind === "inpatient";
  const total = inpatient ? linesTotal : Math.round(linesTotal / 100) * 100;
  const collecting = canCollect && !inpatient && priceKnown;
  const receivedText = received ?? (total ? String(total / 100) : "");
  const receivedPaise = readRupees(receivedText);
  const change = mode === "cash" && receivedPaise !== null ? Math.max(0, receivedPaise - total) : 0;
  const scheduled = lines.some((line, i) => checks[i].included && (line.medicine.schedule === "H" || line.medicine.schedule === "H1"));
  const needsPrescriber = scheduled && !customer.consultation && !inpatient && !(customer.prescriberName.trim() && customer.prescriberAddress.trim());

  const problem =
    !included.length ? "Enter units for at least one medicine"
    : checks.find((c) => c.problem) ? `${lines[checks.findIndex((c) => c.problem)].medicine.name}: ${checks.find((c) => c.problem)!.problem}`
    : inpatient && !customer.admission ? "Choose the inpatient"
    : customer.kind === "patient" && !customer.patient ? "Choose the patient"
    : needsPrescriber ? "Schedule H and H1 medicines need the doctor's name and address"
    : scheduled && !customer.name.trim() ? "Schedule H and H1 medicines need the customer's name"
    : collecting && receivedPaise === null ? "The amount is not valid"
    : collecting && mode !== "cash" && (receivedPaise ?? 0) > total ? "The amount is more than the total"
    : "";

  const patchLine = (key: string, changeTo: Partial<SaleLineDraft>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...changeTo } : l)));
  const toUnits = (key: string) => requestAnimationFrame(() => focusField(root.current?.querySelector<HTMLElement>(`[data-units="${key}"]`)));

  const addMedicine = (medicine: Medicine, batches?: Batch[], note = "") => {
    const open = lines.find((l) => l.medicine._id === medicine._id);
    if (open) return toUnits(open.key);
    const key = newKey();
    setLines((all) => [...all, { key, medicine, batches, batch: "", units: "", discount: "", note }]);
    toUnits(key);
    if (!batches) void loadStock(medicine._id).then((detail) => patchLine(key, { batches: detail?.batches ?? null, ...(detail ? { medicine: detail.medicine } : {}) }), () => patchLine(key, { batches: null }));
  };

  const addOrder = async (order: MedicationOrder) => {
    const detail = order.medicine ? await loadStock(order.medicine) : null;
    if (detail) addMedicine(detail.medicine, detail.batches, orderNote(order));
    else {
      setQuery(order.name.split(" ")[0]);
      search.current?.focus();
    }
  };

  const chooseAdmission = async (row: AdmissionRow) => {
    setCustomer({ ...EMPTY_CUSTOMER, kind: "inpatient", patient: row.patient, name: row.patient.name, phone: row.patient.phone, admission: { _id: row._id, ipdNo: row.ipdNo, place: `${row.ward.name} ${row.bed.label}` } });
    setOrders(await loadWardOrders(row._id));
  };

  const toPayment = () => focusField(collecting ? amount.current : finishButton.current);

  const finish = async () => {
    if (busy.current || done) return;
    setTried(true);
    if (problem) return setError("");
    busy.current = true;
    setSaving(true);
    setError("");
    const paid = collecting ? Math.min(receivedPaise ?? 0, total) : 0;
    const input: SaleInput = {
      requestKey,
      patient: customer.patient?._id,
      customerName: customer.name.trim(),
      customerPhone: customer.phone.trim(),
      prescriberName: customer.prescriberName.trim(),
      prescriberAddress: customer.prescriberAddress.trim(),
      consultation: customer.consultation || undefined,
      admission: customer.admission?._id,
      lines: lines.flatMap((line, i) => {
        const check = checks[i];
        if (!check.included || !check.units) return [];
        if (!check.parts.length) return [{ medicine: line.medicine._id, units: check.units, discountPaise: 0 }];
        // The batches on screen are the strips in hand, so name them.
        let discount = check.discountPaise;
        return check.parts.map((part) => {
          const share = Math.min(discount, Math.round((part.batch.packMrpPaise * part.units) / part.batch.unitsPerPack));
          discount -= share;
          return { medicine: line.medicine._id, units: part.units, batch: part.batch._id, discountPaise: share };
        });
      }),
      ...(paid > 0 ? { payment: { mode, amountPaise: paid, reference: reference.trim() } } : {}),
    };
    try {
      sessionStorage.setItem(storeKey, JSON.stringify({ requestKey, customer, lines, mode, received, reference } satisfies Draft));
    } catch {}
    const result = await createSale(input).catch(() => ({ success: false, unsure: true, message: "", data: undefined }));
    busy.current = false;
    setSaving(false);
    if (result.success && result.data) {
      sessionStorage.removeItem(storeKey);
      setDone({ sale: result.data, changePaise: change, expectedPaise: priceKnown ? total : result.data.totalPaise, askedPaise: paid });
      window.scrollTo({ top: 0 });
      return;
    }
    if (result.unsure) {
      setResumed(true);
      return setError("No answer from the server. Check the connection and finish again. This sale will not be charged twice.");
    }
    // A clear refusal: nothing was sold, so the next try is a new sale. Fresh batch figures come with it.
    sessionStorage.removeItem(storeKey);
    setRequestKey(newKey());
    setResumed(false);
    setTried(false);
    setError(result.message ?? "The sale was not saved. Try again.");
    for (const line of lines) if (line.batches) void loadStock(line.medicine._id).then((detail) => detail && patchLine(line.key, { batches: detail.batches, batch: "" }));
  };

  if (done) return <SaleDone done={done} today={today} onNew={onNew} />;

  const missing = (prefill?.items ?? []).filter((item) => !item.medicine || item.medicine.schedule === "X");
  const left = lines.length - included.length;

  return (
    <div
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.ctrlKey && !e.repeat) {
          e.preventDefault();
          void finish();
        }
      }}
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <div className="grid min-w-0 gap-4">
        {resumed && <p role="status" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">This sale was sent but no answer arrived. Finish it again to see what happened. If it was already saved, you will get the same bill back.</p>}
        {prefill?.dispensed && <p role="status" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm font-medium">Medicines were already dispensed on this prescription. Check the earlier sale before giving more.</p>}
        <div className="rounded-xl border bg-card p-4">
          <SaleCustomerPanel customer={customer} onChange={(next) => { setCustomer(next); if (next.kind !== "inpatient" || !next.admission) setOrders([]); }} onAdmission={(row) => void chooseAdmission(row)} fixed={Boolean(prefill)} source={prefill?.source ?? ""} needsPrescriber={needsPrescriber} />
        </div>

        <MedicineSearch inputRef={search} query={query} onQuery={setQuery} onPick={(m) => addMedicine(m)} onDone={toPayment} blockReason={(m) => (m.schedule === "X" ? "Schedule X: use the manual register" : m.stockUnits <= 0 ? "Out of stock" : null)} />

        {missing.length > 0 && (
          <div className="rounded-xl border border-dashed px-4 py-3">
            <p className="text-sm font-medium">Prescribed, but not matched to the medicine list</p>
            <ul className="mt-1 divide-y">
              {missing.map((item) => (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">{item.name}<span className="block text-xs text-muted-foreground">{item.medicine?.schedule === "X" ? "Schedule X medicines are not supported. Use your manual register." : item.detail}</span></span>
                  {!item.medicine && <Button size="sm" variant="outline" onClick={() => { setQuery(item.name.split(" ")[0]); search.current?.focus(); }}>Find</Button>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="overflow-hidden rounded-xl border bg-card" onKeyDown={(e) => moveOnEnter(e, () => search.current?.focus())}>
          {lines.length ? (
            <>
              <SaleLineHead />
              <ul>{lines.map((line, i) => <SaleLineRow key={line.key} line={line} check={checks[i]} today={today} onChange={(c) => patchLine(line.key, c)} onRemove={() => setLines(lines.filter((l) => l.key !== line.key))} />)}</ul>
            </>
          ) : (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <PackageOpen className="mb-3 size-6 text-muted-foreground" />
              <p className="font-medium">No medicines yet</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">Type a name, press Enter to add it, then type the units and press Enter for the next one.</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:sticky lg:top-20">
        {orders.length > 0 && (
          <Panel title="Ordered on the ward" flush>
            <ul className="max-h-72 divide-y overflow-y-auto">
              {orders.map((o) => (
                <li key={o._id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span className="min-w-0 text-sm">{o.name}<span className="block text-xs text-muted-foreground">{orderNote(o)}</span></span>
                  <Button size="sm" variant="outline" disabled={lines.some((l) => l.medicine._id === o.medicine)} onClick={() => void addOrder(o).catch(() => toast.error("Could not load this medicine. Try again."))}>{o.medicine ? "Add" : "Find"}</Button>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-muted-foreground">{included.length} {included.length === 1 ? "medicine" : "medicines"}{left > 0 && `, ${left} left out`}</span>
            <span className="font-display text-3xl font-semibold">{priceKnown ? money(total) : "-"}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{inpatient ? "Goes on the inpatient running bill. No payment is taken here." : priceKnown ? "GST is included in the MRP." : "The price is worked out when you save."}</p>

          {collecting && (
            <div className="mt-4 grid gap-3">
              <PayModes value={mode} onChange={setMode} />
              <FormField label={mode === "cash" ? "Cash received ₹" : "Amount ₹"} name="received" hint={receivedPaise !== null && receivedPaise < total && included.length > 0 ? `${money(total - receivedPaise)} will stay due on the bill` : undefined}>
                <Input ref={amount} id="received" inputMode="decimal" autoComplete="off" value={receivedText} onChange={(e) => setReceived(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); if (!e.repeat) finishButton.current?.focus(); } }} className="h-11 text-right text-lg font-semibold tabular-nums md:text-lg" />
              </FormField>
              {change > 0 && <p className="flex items-baseline justify-between rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">Change to give<span className="font-display text-lg font-semibold">{money(change)}</span></p>}
              {mode !== "cash" && <FormField label="Reference" name="reference"><Input id="reference" autoComplete="off" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} className="h-9" /></FormField>}
            </div>
          )}

          {(error || (tried && problem)) && <p role="alert" className="mt-4 text-sm font-medium text-warning">{error || problem}</p>}
          <Button ref={finishButton} size="lg" disabled={saving} aria-disabled={Boolean(problem)} onClick={() => void finish()} onKeyDown={(e) => e.repeat && e.preventDefault()} className="mt-4 h-12 w-full text-base aria-disabled:opacity-60">
            {saving ? "Saving" : inpatient ? "Add to running bill" : collecting && (receivedPaise ?? 0) > 0 ? `Take ${money(Math.min(receivedPaise ?? 0, total))} and finish` : "Save without payment"}
          </Button>
          <p className="mt-2 hidden text-center text-xs text-muted-foreground lg:block">Enter on an empty search goes to payment. Ctrl and Enter finishes.</p>
        </Panel>

        {!prefill && !lines.length && waiting.length > 0 && (
          <Panel title="Prescriptions waiting" flush>
            <ul className="divide-y">
              {waiting.map((w) => (
                <li key={w.consultation}>
                  <Link href={`/pharmacy/sale?rx=${w.consultation}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-muted">
                    <span className="min-w-0"><span className="block truncate font-medium">{w.patient}</span><span className="block truncate text-xs text-muted-foreground">{w.doctor}, {time(w.signedAt)}</span></span>
                    <StatusBadge status="items" tone="info">{w.items} {w.items === 1 ? "item" : "items"}</StatusBadge>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
