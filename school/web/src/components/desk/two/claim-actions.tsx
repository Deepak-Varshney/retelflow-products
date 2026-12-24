"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { confirmClaim, rejectClaim } from "@/actions/desk-collect";
import { ConfirmButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/format";
import type { PaymentClaim } from "@/lib/types";
import { ReasonDialog } from "./reason-dialog";

/** The bank reference, large, and copied with one tap. */
export function CopyUtr({ utr }: { utr: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(utr);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy. Select the number and copy it.");
    }
  };
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted py-1 pr-1 pl-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">UTR</p>
        <p className="font-display text-xl font-semibold break-all tabular-nums select-all">{utr}</p>
      </div>
      <Button variant="ghost" size="icon-lg" onClick={copy} aria-label="Copy UTR" title="Copy UTR">{copied ? <Check className="text-success" /> : <Copy />}</Button>
    </div>
  );
}

export function ClaimActions({ claim }: { claim: PaymentClaim }) {
  return (
    <div className="flex gap-2">
      {claim.status === "submitted" && (
        <ReasonDialog trigger={<Button variant="outline" size="lg" className="flex-1">Reject</Button>} title="Reject this payment?" description="The family will see your reason and can send the details again." action={rejectClaim.bind(null, claim._id)} submitLabel="Reject payment" successMessage="Payment rejected" />
      )}
      <ConfirmButton
        variant="default"
        size="lg"
        className="flex-1"
        label={claim.status === "confirming" ? "Finish confirming" : "Confirm"}
        confirmLabel="Yes, it is in the bank"
        title={`Is ${money(claim.amountPaise)} in the bank?`}
        text={`Match UTR ${claim.utr} with your bank statement first. Confirming makes a receipt for ${claim.student.name}.`}
        successMessage="Payment confirmed and receipt made"
        action={confirmClaim.bind(null, claim._id)}
      />
    </div>
  );
}
