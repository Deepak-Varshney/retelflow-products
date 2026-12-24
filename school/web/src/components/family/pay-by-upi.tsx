"use client";

import { useState } from "react";
import { Copy, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { sendClaim } from "@/actions/family";
import { FormDialog, ResponsiveDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { useHydrated, useMedia } from "@/components/mobile/client";
import { SlideTabs } from "@/components/mobile/slide-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, money } from "@/lib/format";
import type { FeeAccount } from "@/lib/types";

type Account = Pick<FeeAccount, "balancePaise" | "overduePaise" | "student"> & { upi: NonNullable<FeeAccount["upi"]> };

const rupees = (paise: number) => (paise / 100).toFixed(2);

/**
 * Paying happens in the family's UPI app and we cannot see it, so nothing here says "paid".
 * The family sends the UTR and the accounts office confirms it.
 */
export function PayByUpi({ account, waitingPaise, mayClaim, school, today }: { account: Account; waitingPaise: number; mayClaim: boolean; school: string; today: string }) {
  const [open, setOpen] = useState(false);
  const { balancePaise, overduePaise, upi, student } = account;
  const partial = overduePaise > 0 && overduePaise < balancePaise;
  const [part, setPart] = useState<"overdue" | "all">("all");
  const amount = partial && part === "overdue" ? overduePaise : balancePaise;
  const phone = useMedia("(pointer: coarse)");
  const hydrated = useHydrated();
  const link = `upi://pay?pa=${encodeURIComponent(upi.id).replace(/%40/g, "@")}&pn=${encodeURIComponent(upi.payeeName || school)}&am=${rupees(amount)}&cu=INR&tn=${encodeURIComponent(`Fees ${student.admissionNo}`)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(upi.id);
      toast.success("UPI ID copied");
    } catch {
      toast.info("Press and hold the UPI ID to copy it");
    }
  };

  return (
    <div className="mt-4 grid gap-2 sm:flex">
      <ResponsiveDialog trigger={<Button size="lg" className="h-13 w-full rounded-xl text-base sm:w-auto sm:min-w-40 sm:px-6">{waitingPaise > 0 ? "Pay again" : "Pay by UPI"}</Button>} title="Pay by UPI" description={waitingPaise > 0 ? `${money(waitingPaise)} is already waiting to be confirmed. Pay again only for a different amount.` : undefined} open={open} onOpenChange={setOpen}>
        <div className="grid gap-4 overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {partial && <SlideTabs label="Amount" value={part} onChange={(v) => setPart(v as "overdue" | "all")} options={[{ value: "all", label: "Full balance" }, { value: "overdue", label: "Overdue only" }]} />}
          <div className="rounded-xl border bg-card p-4">
            <p className="font-display text-[2.2rem] leading-none font-bold tabular-nums">{money(amount)}</p>
            <p className="mt-2 text-sm text-muted-foreground">to {upi.payeeName || school}</p>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-rule pt-2">
              <span className="min-w-0 font-medium break-all select-all">{upi.id}</span>
              <Button variant="outline" onClick={copy}><Copy />Copy</Button>
            </div>
          </div>
          {!hydrated || phone ? (
            <Button size="lg" className="h-13 w-full rounded-xl text-base" nativeButton={false} render={<a href={link} />}><Smartphone />Open UPI app</Button>
          ) : (
            <p className="text-sm text-muted-foreground">Open any UPI app on your phone, pay to this ID, and come back with the UTR.</p>
          )}
          {mayClaim && <Claim student={student._id} amount={amount} today={today} label="I have paid" onSent={() => setOpen(false)} />}
        </div>
      </ResponsiveDialog>
      {mayClaim && <Claim student={student._id} amount={balancePaise} today={today} label="I have already paid" />}
    </div>
  );
}

function Claim({ student, amount, today, label, onSent }: { student: string; amount: number; today: string; label: string; onSent?: () => void }) {
  return (
    <FormDialog
      trigger={<Button size="lg" variant="outline" className="h-13 w-full rounded-xl text-base sm:w-auto sm:px-5">{label}</Button>}
      title="Tell the office you have paid"
      description="They match the UTR with the bank and then send the receipt."
      action={async (form) => {
        const result = await sendClaim(student, form);
        if (result.success) onSent?.();
        return result.success ? { ...result, message: "Sent. Waiting for the accounts office to confirm." } : result;
      }}
      submitLabel="Send"
    >
      <FormField label="UTR" name="utr" hint="Your UPI app shows it in the payment details, usually 12 digits. It may be called UPI reference number.">
        <Input id="utr" name="utr" required minLength={8} maxLength={35} pattern="[A-Za-z0-9 ]{8,35}" autoComplete="off" autoCapitalize="characters" className="h-11 font-medium tracking-wide" />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Amount paid (₹)" name="amount"><Input id="amount" name="amount" inputMode="decimal" required defaultValue={amount % 100 ? rupees(amount) : String(amount / 100)} className="h-11 tabular-nums" /></FormField>
        <FormField label="Paid on" name="paidOn"><Input id="paidOn" name="paidOn" type="date" required defaultValue={today} min={addDays(today, -30)} max={today} className="h-11" /></FormField>
      </div>
    </FormDialog>
  );
}
