import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptText, ShoppingBasket } from "lucide-react";
import { DataList, EmptyState, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Sale } from "@/lib/types";

export const metadata: Metadata = { title: "Pharmacy sales" };

const buyer = (s: Sale) => s.patient?.name || s.customerName || "Walk-in customer";
const state = (s: Sale) => (s.payState ? <StatusBadge status={s.payState} tone={s.payState === "paid" ? "success" : "warning"} /> : <StatusBadge status="running" tone="info">Inpatient bill</StatusBadge>);
const returned = (s: Sale) => s.lines.some((l) => l.returnedUnits > 0) && <StatusBadge status="returned">Has a return</StatusBadge>;

export default async function SalesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("sales");
  const params = await searchParams;
  const range = readRange(params, 1);
  const sales = await load<Paged<Sale>>("/sales", { from: range.from, to: range.to, q: params.q, page: params.page });
  return (
    <>
      <PageHeader title="Pharmacy sales">
        {can(me, "sales", "create") && <Button size="lg" nativeButton={false} render={<Link href="/pharmacy/sale" />}><ShoppingBasket />New sale</Button>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Sale number, name or phone" />
        <RangeFilter {...range} />
      </div>
      <DataList
        rows={sales.items}
        href={(s) => `/pharmacy/sales/${s._id}`}
        empty={<EmptyState icon={ReceiptText} title="No sales in these dates" text="Choose other dates or clear the search." />}
        columns={[
          { key: "no", label: "Sale", render: (s) => s.saleNo },
          { key: "at", label: "When", render: (s) => dateTime(s.at) },
          { key: "who", label: "Customer", render: (s) => <>{buyer(s)}<span className="block text-xs text-muted-foreground">{s.patient?.uhid ?? s.customerPhone}</span></> },
          { key: "items", label: "Medicines", className: "max-w-xs whitespace-normal", render: (s) => <span className="line-clamp-2 text-muted-foreground">{s.lines.map((l) => l.medicine.name).join(", ")}</span> },
          { key: "state", label: "Payment", render: (s) => <span className="flex flex-wrap gap-1">{state(s)}{returned(s)}</span> },
          { key: "total", label: "Total", align: "right", render: (s) => <span className="font-medium">{money(s.totalPaise)}</span> },
        ]}
        card={(s) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="truncate font-medium">{buyer(s)}</p><p className="text-xs text-muted-foreground">{s.saleNo}, {dateTime(s.at)}</p><p className="truncate text-xs text-muted-foreground">{s.lines.map((l) => l.medicine.name).join(", ")}</p></div>
            <div className="grid shrink-0 justify-items-end gap-1"><span className="font-medium tabular-nums">{money(s.totalPaise)}</span>{state(s)}{returned(s)}</div>
          </div>
        )}
      />
      <Pager {...sales} />
    </>
  );
}
