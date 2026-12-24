import type { Metadata } from "next";
import Link from "next/link";
import { WalletCards } from "lucide-react";
import { voidPayment } from "@/actions/payments";
import { apiData } from "@/api/base";
import { ReasonDialog } from "@/components/desk/two/controls";
import { ClearCredit } from "@/components/desk/two/folio-forms";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, PAYMENT_KINDS, PAYMENT_METHODS, type Payment } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Payments" };

const how = (p: Payment) => (p.method === "credit" ? `Pay later${p.dueFrom ? `, ${p.dueFrom}` : ""}` : LABELS[p.method]);
const state = (p: Payment) =>
  p.status === "void" ? <StatusBadge status="void" tone="danger" /> : p.method === "credit" ? <StatusBadge status={p.clearedAt ? "received" : "not_received"} tone={p.clearedAt ? "success" : "warning"} /> : p.kind !== "payment" ? <StatusBadge status={p.kind} tone={p.kind === "refund" ? "info" : "default"} /> : null;
const amount = (p: Payment) => <span className={cn("font-semibold tabular-nums", p.status === "void" && "font-normal text-muted-foreground line-through")}>{p.kind === "refund" ? "-" : ""}{money(p.amountPaise)}</span>;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("payments");
  const { view, ...params } = await searchParams;
  const later = view === "later";
  const payments = await apiData<Paged<Payment>>("/payments", { items: [], total: 0, page: 1, limit: 25 }, later ? { search: params.search, page: params.page, uncleared: true } : params);

  const actions = (p: Payment) => {
    if (p.status === "void") return null;
    return (
      <div className="flex justify-end gap-1">
        {p.method === "credit" && !p.clearedAt && can(me, "payments", "update") && <ClearCredit payment={p} trigger={<Button variant="outline" size="sm">Received</Button>} />}
        {can(me, "folios") && <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/folios/${p.folio}`} />}>{p.kind !== "refund" && can(me, "payments", "update") ? "Bill or refund" : "Bill"}</Button>}
        {!p.clearedAt && can(me, "payments", "delete") && <ReasonDialog trigger={<Button variant="ghost" size="sm" className="text-destructive">Void</Button>} title={`Void ${p.number}?`} text={`Use this only for a wrong entry of ${money(p.amountPaise)}. To give money back, open the bill and use Return money.`} submitLabel="Void payment" successMessage="Payment voided" action={voidPayment.bind(null, p._id)} />}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Payments" description={later ? "Promised by a company or an OTA, and not received yet." : "Every deposit, payment and refund."} />
      <div className="mb-3"><Segmented name="view" options={[{ value: "all", label: "All entries" }, { value: "later", label: "Pay later" }]} /></div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Guest, receipt or reference" />
        {!later && (
          <>
            <DateFilter name="from" label="From" />
            <DateFilter name="to" label="To" />
            <FilterSelect name="method" label="Any method" options={PAYMENT_METHODS.map((m) => ({ value: m, label: LABELS[m] }))} />
            <FilterSelect name="kind" label="Any type" options={PAYMENT_KINDS.map((k) => ({ value: k, label: LABELS[k] }))} />
          </>
        )}
      </div>
      <DataList
        rows={payments.items}
        empty={later ? <EmptyState icon={WalletCards} title="Nothing outstanding" text="Every pay-later amount has been received." /> : <EmptyState icon={WalletCards} title="No payments found" text="Change the dates or the search." />}
        columns={[
          { key: "number", label: "Receipt", render: (p) => <><span className="font-medium">{p.number}</span><span className="block text-xs text-muted-foreground">{dateTime(p.createdAt)}</span></> },
          { key: "guest", label: "Guest", render: (p) => <><span className="block">{p.guestName}</span><span className="text-xs text-muted-foreground">{p.reservationNumber}{p.roomNumber && `, room ${p.roomNumber}`}</span></> },
          { key: "method", label: "Method", render: (p) => <><span className="block">{how(p)}</span><span className="text-xs text-muted-foreground">{p.clearedMethod ? `Received ${date(p.clearedAt)} by ${LABELS[p.clearedMethod]}` : p.reference}</span></> },
          { key: "state", label: "", render: state },
          { key: "amount", label: "Amount", align: "right", render: amount },
          { key: "actions", label: "", align: "right", render: actions },
        ]}
        card={(p) => (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="truncate font-medium">{p.guestName}</p><p className="text-xs text-muted-foreground">{p.number}, {date(p.businessDate)}{p.roomNumber && `, room ${p.roomNumber}`}</p><p className="mt-1 text-sm">{how(p)}</p></div>
              <div className="grid justify-items-end gap-1">{amount(p)}{state(p)}</div>
            </div>
            {actions(p)}
          </div>
        )}
      />
      <Pager {...payments} />
    </>
  );
}
