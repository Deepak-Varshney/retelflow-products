"use client";

import { useId } from "react";
import { Banknote, CreditCard, FileText, Hourglass, Landmark, Minus, Plus, QrCode, type LucideIcon } from "lucide-react";
import { FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { money, toPaise } from "@/lib/format";
import { LABELS, type PaymentMethod } from "@/lib/types";
import { cn } from "@/lib/utils";
import { needsReference, REFERENCE_LABEL, rupees } from "./util";

/** The page's one main action. Sits above the phone dock, so make it the last child of the block it belongs to. */
export function StickyBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("no-print glass sticky bottom-[calc(5.4rem+env(safe-area-inset-bottom))] z-20 mt-5 rounded-2xl border p-2.5 shadow-[0_10px_30px_-14px_rgb(0_0_0/0.35)] lg:bottom-4", className)}>{children}</div>;
}

export function Stepper({ label, value, min = 0, max = 99, onChange, hint }: { label: string; value: number; min?: number; max?: number; onChange: (value: number) => void; hint?: string }) {
  const step = (by: number, name: string, Icon: LucideIcon) => (
    <button type="button" aria-label={`${name} ${label.toLowerCase()}`} disabled={value + by < min || value + by > max} onClick={() => onChange(value + by)} className="press grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-muted disabled:pointer-events-none disabled:opacity-35 lg:size-8">
      <Icon className="size-4" />
    </button>
  );
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-1.5">
      <span className="text-sm font-medium">{label}{hint && <span className="ml-1 font-normal text-muted-foreground">{hint}</span>}</span>
      <div role="group" aria-label={label} className="flex items-center rounded-lg border border-input">
        {step(-1, "Fewer", Minus)}
        <output className="w-7 text-center text-sm font-semibold tabular-nums">{value}</output>
        {step(1, "More", Plus)}
      </div>
    </div>
  );
}

export type Pay = { amount: string; method: PaymentMethod; reference: string; dueFrom: string };
export const emptyPay = (amount = ""): Pay => ({ amount, method: "cash", reference: "", dueFrom: "" });

const METHODS: Record<PaymentMethod, { icon: LucideIcon; label: string }> = {
  cash: { icon: Banknote, label: "Cash" },
  upi: { icon: QrCode, label: "UPI" },
  card: { icon: CreditCard, label: "Card" },
  bank: { icon: Landmark, label: "Bank" },
  cheque: { icon: FileText, label: "Cheque" },
  credit: { icon: Hourglass, label: "Pay later" },
};

export function payError(pay: Pay) {
  if (!toPaise(pay.amount)) return "Enter the amount.";
  if (needsReference(pay.method) && !pay.reference.trim()) return `Enter the ${REFERENCE_LABEL[pay.method]}.`;
  if (pay.method === "credit" && !pay.dueFrom.trim()) return "Enter who will pay.";
  return "";
}

export function payBody(pay: Pay) {
  const reference = needsReference(pay.method) ? pay.reference.trim() : "";
  return { amountPaise: toPaise(pay.amount) ?? 0, method: pay.method, ...(reference && { reference }), ...(pay.method === "credit" && { dueFrom: pay.dueFrom.trim() }) };
}

export function PayFields({ value, onChange, quick = [], credit, label = "Amount" }: { value: Pay; onChange: (value: Pay) => void; quick?: { label: string; paise: number }[]; credit?: boolean; label?: string }) {
  const id = useId();
  const set = (change: Partial<Pay>) => onChange({ ...value, ...change });
  const chips = quick.filter((q) => q.paise > 0);
  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Payment method" className={cn("grid grid-cols-3 gap-2", credit ? "sm:grid-cols-6" : "sm:grid-cols-5")}>
        {(Object.keys(METHODS) as PaymentMethod[]).filter((m) => credit || m !== "credit").map((m) => {
          const { icon: Icon, label: name } = METHODS[m];
          const on = value.method === m;
          return (
            <button key={m} type="button" aria-pressed={on} aria-label={LABELS[m]} onClick={() => set({ method: m })} className={cn("press flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-xs hover:bg-muted", on && "border-primary bg-accent font-semibold text-accent-foreground hover:bg-accent")}>
              <Icon className="size-4.5" />{name}
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={label} name={`${id}-amount`}>
          <Input id={`${id}-amount`} inputMode="decimal" autoComplete="off" placeholder="0" value={value.amount} onChange={(e) => set({ amount: e.target.value })} className="h-10 font-semibold tabular-nums" />
        </FormField>
        {needsReference(value.method) && (
          <FormField label={REFERENCE_LABEL[value.method]!} name={`${id}-ref`}><Input id={`${id}-ref`} autoComplete="off" value={value.reference} onChange={(e) => set({ reference: e.target.value })} className="h-10" /></FormField>
        )}
        {value.method === "credit" && (
          <FormField label="Who will pay" name={`${id}-due`}><Input id={`${id}-due`} placeholder="Company or booking site" value={value.dueFrom} onChange={(e) => set({ dueFrom: e.target.value })} className="h-10" /></FormField>
        )}
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((q) => (
            <button key={q.label} type="button" onClick={() => set({ amount: rupees(q.paise) })} className="press min-h-11 cursor-pointer rounded-lg border px-3 text-xs hover:bg-muted lg:min-h-8">{q.label} <span className="font-semibold tabular-nums">{money(q.paise)}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}
