"use client";

import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { creditNote, sendInvoice } from "@/actions/invoices";
import { ActionButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Invoice } from "@/lib/types";
import { money } from "@/lib/format";
import { ReasonDialog } from "./controls";
import { guard } from "./helpers";

export function InvoiceActions({ invoice, canSend, canCredit }: { invoice: Pick<Invoice, "_id" | "number" | "totalPaise" | "kind" | "status">; canSend: boolean; canCredit: boolean }) {
  const router = useRouter();
  const live = invoice.kind !== "credit_note" && invoice.status === "issued";
  return (
    <>
      {canSend && live && <ActionButton variant="outline" successMessage="Message saved. It goes out when WhatsApp is connected." action={() => guard(() => sendInvoice(invoice._id))}><Send />Send on WhatsApp</ActionButton>}
      {canCredit && live && (
        <ReasonDialog
          trigger={<Button variant="destructive">Credit note</Button>}
          title={`Cancel ${invoice.number} with a credit note?`}
          text={`A credit note for the full ${money(invoice.totalPaise)} is issued, this invoice is marked cancelled and the bill opens again for changes. This cannot be undone.`}
          submitLabel="Issue credit note"
          successMessage="Credit note issued. The bill is open again."
          placeholder="Wrong GSTIN on the invoice"
          action={async (reason) => {
            const result = await creditNote(invoice._id, reason);
            if (result.success && result.data?._id) router.push(`/invoices/${result.data._id}`);
            return result;
          }}
        />
      )}
    </>
  );
}
