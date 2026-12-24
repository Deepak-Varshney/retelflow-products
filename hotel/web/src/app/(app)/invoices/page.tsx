import type { Metadata } from "next";
import { ReceiptText } from "lucide-react";
import { apiData } from "@/api/base";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { date, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { INVOICE_KINDS, LABELS, type InvoiceRow } from "@/lib/types";

export const metadata: Metadata = { title: "Invoices" };

const state = (i: InvoiceRow) =>
  i.status === "cancelled" ? <StatusBadge status="cancelled" tone="danger" /> : i.kind === "credit_note" ? <StatusBadge status="credit_note" tone="info">Credit note</StatusBadge> : null;
const total = (i: InvoiceRow) => <span className="font-semibold tabular-nums">{i.kind === "credit_note" ? "-" : ""}{money(i.totalPaise)}</span>;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("invoices");
  const params = await searchParams;
  const invoices = await apiData<Paged<InvoiceRow>>("/invoices", { items: [], total: 0, page: 1, limit: 25 }, params);
  return (
    <>
      <PageHeader title="Invoices" description="Made at check-out. To correct one, open it and issue a credit note." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Number, guest or GSTIN" />
        <DateFilter name="from" label="From" />
        <DateFilter name="to" label="To" />
        <FilterSelect name="kind" label="All documents" options={INVOICE_KINDS.map((k) => ({ value: k, label: LABELS[k] }))} />
      </div>
      <DataList
        rows={invoices.items}
        href={(i) => `/invoices/${i._id}`}
        empty={<EmptyState icon={ReceiptText} title="No invoices found" text="Change the dates or the search. New invoices are made at check-out." />}
        columns={[
          { key: "number", label: "Number", render: (i) => i.number },
          { key: "date", label: "Date", render: (i) => date(i.date) },
          { key: "guest", label: "Guest", render: (i) => <><span className="block">{i.guestName}</span>{i.roomNumber && <span className="text-xs text-muted-foreground">Room {i.roomNumber}</span>}</> },
          { key: "gstin", label: "GSTIN", render: (i) => i.gstin || <span className="text-muted-foreground">-</span>, className: "hidden lg:table-cell" },
          { key: "state", label: "", render: (i) => <>{state(i)}{i.againstNumber && <span className="block text-xs text-muted-foreground">for {i.againstNumber}</span>}</> },
          { key: "taxable", label: "Taxable", align: "right", render: (i) => money(i.taxablePaise), className: "hidden lg:table-cell" },
          { key: "tax", label: "GST", align: "right", render: (i) => money(i.taxPaise), className: "hidden lg:table-cell" },
          { key: "total", label: "Total", align: "right", render: total },
        ]}
        card={(i) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="font-medium">{i.number}</p><p className="truncate text-sm">{i.guestName}{i.roomNumber && `, room ${i.roomNumber}`}</p><p className="text-xs text-muted-foreground">{date(i.date)}</p></div>
            <div className="grid justify-items-end gap-1">{total(i)}{state(i)}</div>
          </div>
        )}
      />
      <Pager {...invoices} />
    </>
  );
}
