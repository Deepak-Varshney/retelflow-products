import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { load } from "@/components/desk/one/load";
import { dayRange } from "@/components/desk/one/text";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, label, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { BILL_KINDS, PAY_STATES, type BillRow } from "@/lib/types";

export const metadata: Metadata = { title: "Bills" };

const KIND: Record<BillRow["kind"], string> = { opd: "OPD", lab: "Lab", pharmacy: "Pharmacy", ipd: "Inpatient" };

export default async function BillsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("bills");
  const params = await searchParams;
  // Today's bills by default. Looking for dues or one bill needs older ones too, up to the server's one year.
  const { from, to } = dayRange(params.from, params.to, todayIST(), params.state || params.q ? 365 : 0);
  const bills = await load<Paged<BillRow>>("/bills", { kind: params.kind, state: params.state, q: params.q, from, to, page: params.page });
  const status = (b: BillRow) => <StatusBadge status={b.status === "cancelled" ? "cancelled" : b.payState} />;
  return (
    <>
      <PageHeader title="Bills" description={from === to ? date(from) : `${date(from)} to ${date(to)}`}>
        {can(me, "bills", "create") && <Button size="lg" nativeButton={false} render={<Link href="/billing/new" />}><ReceiptText />New bill</Button>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput name="q" placeholder="Bill number or name" />
        <FilterSelect name="state" label="Any payment state" options={PAY_STATES.map((s) => ({ value: s, label: label(s) }))} />
        <FilterSelect name="kind" label="All bills" options={BILL_KINDS.map((k) => ({ value: k, label: KIND[k] }))} />
        <DateFilter name="from" label="From" fallback={from} />
        <span className="text-sm text-muted-foreground">to</span>
        <DateFilter name="to" label="To" fallback={to} />
      </div>
      <DataList
        rows={bills.items}
        href={(b) => `/bills/${b._id}`}
        empty={<EmptyState icon={ReceiptText} title="No bills here" text="Change the dates or filters to see more." />}
        columns={[
          { key: "no", label: "Bill", render: (b) => b.billNo, className: "tabular-nums" },
          { key: "name", label: "Patient", render: (b) => <>{b.patient?.name ?? b.customerName}<span className="block text-xs text-muted-foreground">{b.patient?.uhid}</span></> },
          { key: "kind", label: "For", render: (b) => KIND[b.kind] },
          { key: "date", label: "Date", render: (b) => date(b.date) },
          { key: "total", label: "Total", align: "right", render: (b) => money(b.totalPaise) },
          { key: "due", label: "Balance", align: "right", render: (b) => (b.balancePaise ? (b.balancePaise < 0 ? `${money(-b.balancePaise)} to return` : money(b.balancePaise)) : "-") },
          { key: "state", label: "", align: "right", render: status },
        ]}
        card={(b) => (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{b.patient?.name ?? b.customerName}</p>
              <p className="truncate text-xs text-muted-foreground">{b.billNo}, {KIND[b.kind]}, {date(b.date)}</p>
            </div>
            <div className="grid justify-items-end gap-1"><span className="text-sm font-semibold tabular-nums">{money(b.totalPaise)}</span>{status(b)}</div>
          </div>
        )}
      />
      <Pager {...bills} />
    </>
  );
}
