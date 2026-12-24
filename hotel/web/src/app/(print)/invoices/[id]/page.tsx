import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api } from "@/api/base";
import { InvoiceActions } from "@/components/desk/two/invoice-actions";
import { InvoiceSheet } from "@/components/desk/two/invoice-sheet";
import { PrintButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { Invoice } from "@/lib/types";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("invoices");
  const { id } = await params;
  const result = await api<Invoice>(`/invoices/${encodeURIComponent(id)}`);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const invoice = result.data;
  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Button variant="ghost" nativeButton={false} render={<Link href="/invoices" />}><ArrowLeft />Invoices</Button>
        {can(me, "folios") && <Button variant="ghost" nativeButton={false} render={<Link href={`/folios/${invoice.folio}`} />}>Open the bill</Button>}
        <div className="ml-auto flex flex-wrap gap-2">
          <InvoiceActions invoice={invoice} canSend={can(me, "invoices", "create")} canCredit={can(me, "invoices", "delete")} />
          <PrintButton label="Print or save PDF" />
        </div>
      </div>
      <InvoiceSheet invoice={invoice} logoUrl={me.org.logoUrl} hotelName={me.org.name} />
    </>
  );
}
