import { StatusBadge } from "@/components/kit";
import { dateTime, label, money } from "@/lib/format";
import type { Payment } from "@/lib/types";
import { PrintPageButton } from "./controls";

const MODE: Record<Payment["mode"], string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank" };
export const modeName = (mode: Payment["mode"]) => MODE[mode];

/** Money received and given back, with a receipt for each. */
export function PaymentList({ payments, empty }: { payments: Payment[]; empty: string }) {
  if (!payments.length) return <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">{empty}</p>;
  return (
    <ul className="divide-y">
      {payments.map((p) => (
        <li key={p._id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4 text-sm lg:pl-5">
          <span className="min-w-0 flex-1">
            <span className="block font-medium tabular-nums">{p.kind === "refund" && "- "}{money(p.amountPaise)}</span>
            <span className="block text-xs text-muted-foreground">{[label(p.kind), modeName(p.mode), p.reference, dateTime(p.at), p.by.name].filter(Boolean).join(", ")}</span>
          </span>
          {p.status === "posted" ? <PrintPageButton path={`/print/receipt/${p._id}`} label={`Print receipt ${p.receiptNo}`} variant="ghost" iconOnly /> : <StatusBadge status={p.status} />}
        </li>
      ))}
    </ul>
  );
}
