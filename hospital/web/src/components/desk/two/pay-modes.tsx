"use client";

import { Banknote, CreditCard, Landmark, Smartphone } from "lucide-react";
import { PAYMENT_MODES, type PaymentMode } from "@/lib/types";
import { cn } from "@/lib/utils";

const LOOK = {
  cash: { label: "Cash", icon: Banknote },
  upi: { label: "UPI", icon: Smartphone },
  card: { label: "Card", icon: CreditCard },
  bank: { label: "Bank", icon: Landmark },
} as const;

/** Arrow keys move between the modes, as in any radio group. */
export function PayModes({ value, onChange, name = "mode" }: { value: PaymentMode; onChange: (mode: PaymentMode) => void; name?: string }) {
  return (
    <fieldset className="grid grid-cols-4 gap-1.5">
      <legend className="sr-only">Paid by</legend>
      {PAYMENT_MODES.map((mode) => {
        const { label, icon: Icon } = LOOK[mode];
        return (
          <label key={mode} className={cn("press grid h-14 cursor-pointer place-items-center content-center gap-1 rounded-lg border text-xs has-focus-visible:ring-3 has-focus-visible:ring-ring/50", value === mode ? "border-primary bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted")}>
            <input type="radio" name={name} value={mode} checked={value === mode} onChange={() => onChange(mode)} className="sr-only" />
            <Icon className="size-4" />
            {label}
          </label>
        );
      })}
    </fieldset>
  );
}
