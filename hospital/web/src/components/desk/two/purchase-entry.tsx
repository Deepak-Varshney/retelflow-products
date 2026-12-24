"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { createPurchase } from "@/actions/pharmacy";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money } from "@/lib/format";
import { TAX_RATES, type Medicine, type Supplier } from "@/lib/types";
import { cn } from "@/lib/utils";
import { focusField, moveOnEnter, newKey } from "./keys";
import { MedicineForm } from "./medicine-form";
import { MedicineSearch } from "./medicine-search";
import { readRupees } from "./sale-types";
import { expiryText, readExpiry, unitText } from "./stock-math";
import { SupplierForm } from "./supplier-form";

type Line = { key: string; medicine: Medicine; batchNo: string; expiry: string; packs: string; free: string; cost: string; mrp: string; taxRate: number };
const GRID = "lg:grid-cols-[minmax(0,1fr)_8rem_5.5rem_4.5rem_4.5rem_6.5rem_6.5rem_5rem_6.5rem_2rem]";

function read(line: Line, today: string) {
  const expiry = readExpiry(line.expiry);
  const packs = /^\d{1,5}$/.test(line.packs.trim()) ? Number(line.packs) : null;
  const free = line.free.trim() ? (/^\d{1,5}$/.test(line.free.trim()) ? Number(line.free) : null) : 0;
  const cost = line.cost.trim() ? readRupees(line.cost) : null;
  const mrp = line.mrp.trim() ? readRupees(line.mrp) : null;
  const taxable = (packs ?? 0) * (cost ?? 0);
  const tax = Math.round((taxable * line.taxRate) / 100);
  const problem =
    !line.batchNo.trim() ? "Enter the batch number"
    : !expiry ? "Enter the expiry as MM/YY"
    : expiry <= today ? "This expiry has passed"
    : packs === null || packs + (free ?? 0) === 0 ? "Enter the packs received"
    : free === null ? "Free packs must be a whole number"
    : cost === null ? "Enter the cost of one pack"
    : !mrp ? "Enter the MRP of one pack"
    : cost > mrp ? "The cost is above the MRP. Check both."
    : "";
  return { expiry, packs, free, cost, mrp, taxable, tax, problem };
}

/** Type the supplier's invoice line by line. Enter moves across the line, then back to the search. */
export function PurchaseEntry({ suppliers: known, today, canAddMedicine }: { suppliers: Supplier[]; today: string; canAddMedicine: boolean }) {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState(known);
  const [supplier, setSupplier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceOn, setInvoiceOn] = useState(today);
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [requestKey] = useState(newKey);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLDivElement>(null);

  const rows = lines.map((line) => read(line, today));
  const taxable = rows.reduce((sum, r) => sum + r.taxable, 0);
  const tax = rows.reduce((sum, r) => sum + r.tax, 0);
  const problem = !supplier ? "Choose the supplier" : !invoiceNo.trim() ? "Enter the invoice number" : !invoiceOn || invoiceOn > today ? "Check the invoice date" : !lines.length ? "Add at least one medicine" : rows.some((r) => r.problem) ? "Some lines are not complete" : "";

  const patch = (key: string, change: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const add = (medicine: Medicine) => {
    const key = newKey();
    setLines((all) => [...all, { key, medicine, batchNo: "", expiry: "", packs: "", free: "", cost: "", mrp: "", taxRate: medicine.taxRate }]);
    requestAnimationFrame(() => focusField(table.current?.querySelector<HTMLElement>(`[data-first="${key}"]`)));
  };

  const save = () => {
    setTried(true);
    setError("");
    if (problem || pending) return;
    start(async () => {
      const result = await createPurchase({
        requestKey,
        supplier,
        invoiceNo: invoiceNo.trim(),
        invoiceOn,
        lines: lines.map((l, i) => ({ medicine: l.medicine._id, batchNo: l.batchNo.trim().toUpperCase(), expiry: rows[i].expiry!, packs: rows[i].packs!, freePacks: rows[i].free!, packCostPaise: rows[i].cost!, packMrpPaise: rows[i].mrp!, taxRate: l.taxRate })),
      }).catch(() => null);
      if (!result?.success) return setError(result?.message ?? "No answer from the server. Save again, the invoice will be entered once.");
      toast.success(`${result.data?.purchaseNo ?? "Purchase"} saved. Stock is updated.`);
      router.push("/pharmacy/purchases");
    });
  };

  const box = (line: Line, name: "batchNo" | "expiry" | "packs" | "free" | "cost" | "mrp", text: string, props: React.ComponentProps<"input"> = {}) => (
    <div>
      <label htmlFor={`${name}-${line.key}`} className="mb-1 block text-xs text-muted-foreground lg:sr-only">{text}</label>
      <Input id={`${name}-${line.key}`} data-step data-first={name === "batchNo" ? line.key : undefined} autoComplete="off" enterKeyHint="next" value={line[name]} onChange={(e) => patch(line.key, { [name]: e.target.value })} {...props} className={cn("tabular-nums", name !== "batchNo" && "text-right", props.className)} />
    </div>
  );

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_11rem] lg:p-5">
        <FormField label="Supplier" name="supplier" className="sm:col-span-2 lg:col-span-1">
          <div className="flex gap-2">
            <NativeSelect id="supplier" autoFocus value={supplier} onChange={(e) => setSupplier(e.target.value)} className="min-w-0 flex-1 [&>select]:h-9">
              <NativeSelectOption value="">{suppliers.length ? "Choose a supplier" : "No suppliers yet, add one"}</NativeSelectOption>
              {suppliers.map((s) => <NativeSelectOption key={s._id} value={s._id}>{s.name}</NativeSelectOption>)}
            </NativeSelect>
            <SupplierForm trigger={<Button size="lg" variant="outline"><Plus />New</Button>} onSaved={(s) => { setSuppliers([...suppliers, s]); setSupplier(s._id); }} />
          </div>
        </FormField>
        <FormField label="Invoice number" name="invoiceNo"><Input id="invoiceNo" autoComplete="off" maxLength={40} value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className="h-9" /></FormField>
        <FormField label="Invoice date" name="invoiceOn"><Input id="invoiceOn" type="date" max={today} value={invoiceOn} onChange={(e) => setInvoiceOn(e.target.value)} className="h-9" /></FormField>
      </div>

      <div className="flex gap-2">
        <div className="min-w-0 flex-1"><MedicineSearch inputRef={search} query={query} onQuery={setQuery} onPick={add} placeholder="Type a medicine from the invoice" /></div>
        {canAddMedicine && <MedicineForm trigger={<Button variant="outline" className="h-11"><Plus /><span className="max-sm:sr-only">New medicine</span></Button>} onSaved={add} />}
      </div>

      <div ref={table} onKeyDown={(e) => moveOnEnter(e, () => focusField(search.current))} className="overflow-hidden rounded-xl border bg-card">
        <div className={cn("hidden gap-x-2 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground lg:grid", GRID)}>
          <span>Medicine</span><span>Batch</span><span className="text-right">Expiry</span><span className="text-right">Packs</span><span className="text-right">Free</span><span className="text-right">Cost ₹</span><span className="text-right">MRP ₹</span><span>GST</span><span className="text-right">Total</span><span />
        </div>
        {!lines.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">Search a medicine above to enter the first line. Cost is for one pack, before GST.</p>}
        <ul>
          {lines.map((l, i) => {
            const r = rows[i];
            return (
              <li key={l.key} className={cn("grid grid-cols-3 items-start gap-2 border-b px-4 py-3 last:border-b-0 lg:py-2", GRID)}>
                <div className="col-span-2 min-w-0 lg:col-span-1">
                  <p className="text-sm font-medium">{l.medicine.name} {l.medicine.strength}</p>
                  <p className="text-xs text-muted-foreground">{r.packs !== null && r.packs + (r.free ?? 0) > 0 ? `${unitText((r.packs + (r.free ?? 0)) * l.medicine.unitsPerPack, l.medicine.unit)} into stock` : `Pack of ${l.medicine.unitsPerPack}`}</p>
                </div>
                <button type="button" aria-label={`Remove ${l.medicine.name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="press -mt-2 -mr-2 grid size-11 cursor-pointer place-items-center justify-self-end rounded-lg text-muted-foreground hover:bg-muted lg:order-last lg:mt-0 lg:mr-0 lg:size-8"><X className="size-4" /></button>
                {box(l, "batchNo", "Batch", { maxLength: 30, className: "uppercase" })}
                {box(l, "expiry", "Expiry MM/YY", { placeholder: "MM/YY", inputMode: "text", maxLength: 7, title: r.expiry ? expiryText(r.expiry) : undefined })}
                {box(l, "packs", "Packs", { inputMode: "numeric" })}
                {box(l, "free", "Free packs", { inputMode: "numeric" })}
                {box(l, "cost", "Cost ₹", { inputMode: "decimal" })}
                {box(l, "mrp", "MRP ₹", { inputMode: "decimal" })}
                <div>
                  <label htmlFor={`tax-${l.key}`} className="mb-1 block text-xs text-muted-foreground lg:sr-only">GST</label>
                  <NativeSelect id={`tax-${l.key}`} value={l.taxRate} onChange={(e) => patch(l.key, { taxRate: Number(e.target.value) })} className="w-full">{TAX_RATES.map((t) => <NativeSelectOption key={t} value={t}>{t}%</NativeSelectOption>)}</NativeSelect>
                </div>
                <p className="col-span-2 self-end pb-2.5 text-right text-sm font-medium tabular-nums lg:col-span-1 lg:self-auto lg:pt-1.5 lg:pb-0"><span className="mr-2 font-normal text-muted-foreground lg:sr-only">Total</span>{money(r.taxable + r.tax)}</p>
                {tried && r.problem && <p className="order-last col-span-full text-xs font-medium text-warning">{r.problem}</p>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-card p-4 lg:p-5">
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div><dt className="text-muted-foreground">Before GST</dt><dd className="font-medium tabular-nums">{money(taxable)}</dd></div>
          <div><dt className="text-muted-foreground">GST</dt><dd className="font-medium tabular-nums">{money(tax)}</dd></div>
          <div><dt className="text-muted-foreground">Invoice total</dt><dd className="font-display text-xl font-semibold">{money(taxable + tax)}</dd></div>
        </dl>
        <div className="w-full sm:w-auto">
          {(error || (tried && problem)) && <p role="alert" className="mb-2 text-sm font-medium text-warning sm:text-right">{error || problem}</p>}
          <Button size="lg" disabled={pending} onClick={save} className="w-full sm:ml-auto sm:flex sm:w-auto sm:min-w-40">{pending ? "Saving" : "Save and add to stock"}</Button>
        </div>
      </div>
    </div>
  );
}
