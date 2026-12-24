import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Truck } from "lucide-react";
import { apiData } from "@/api/base";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { PurchaseLines } from "@/components/desk/two/purchase-lines";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import { SupplierForm } from "@/components/desk/two/supplier-form";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Purchase, Supplier } from "@/lib/types";

export const metadata: Metadata = { title: "Purchases" };

const none = { items: [], total: 0, page: 1, limit: 100 };

async function PurchaseList({ params }: { params: Params }) {
  const range = readRange(params, 90);
  const [purchases, suppliers] = await Promise.all([
    load<Paged<Purchase>>("/purchases", { from: range.from, to: range.to, supplier: params.supplier, page: params.page }),
    apiData<Paged<Supplier>>("/suppliers", none, { limit: 100 }),
  ]);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <FilterSelect name="supplier" label="All suppliers" options={suppliers.items.map((s) => ({ value: s._id, label: s.name }))} />
        <RangeFilter {...range} />
      </div>
      <DataList
        rows={purchases.items}
        empty={<EmptyState icon={Truck} title="No purchases in these dates" text="Enter a supplier's invoice to bring stock in." />}
        columns={[
          { key: "no", label: "Purchase", render: (p) => <PurchaseLines purchase={p} /> },
          { key: "supplier", label: "Supplier", render: (p) => p.supplier.name },
          { key: "invoice", label: "Invoice", render: (p) => <>{p.invoiceNo}<span className="block text-xs text-muted-foreground">{date(p.invoiceOn)}</span></> },
          { key: "lines", label: "Medicines", align: "right", render: (p) => p.lines?.length ?? "-" },
          { key: "by", label: "Entered", render: (p) => <>{date(p.createdAt)}<span className="block text-xs text-muted-foreground">{p.by.name}</span></> },
          { key: "tax", label: "GST", align: "right", render: (p) => money(p.taxPaise) },
          { key: "total", label: "Total", align: "right", render: (p) => <span className="font-medium">{money(p.totalPaise)}</span> },
        ]}
        card={(p) => <div className="flex items-start justify-between gap-3 text-sm"><div className="min-w-0"><p className="font-medium">{p.supplier.name}</p><p className="text-xs text-muted-foreground">Invoice {p.invoiceNo}, {date(p.invoiceOn)}</p><PurchaseLines purchase={p} /></div><span className="font-medium tabular-nums">{money(p.totalPaise)}</span></div>}
      />
      <Pager {...purchases} />
    </>
  );
}

async function SupplierList({ params, editable }: { params: Params; editable: boolean }) {
  const suppliers = await load<Paged<Supplier>>("/suppliers", { q: params.q, page: params.page });
  const edit = (s: Supplier) => editable && <SupplierForm supplier={s} trigger={<Button size="sm" variant="ghost">Edit</Button>} />;
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2"><SearchInput name="q" placeholder="Search supplier" /></div>
      <DataList
        rows={suppliers.items}
        empty={<EmptyState icon={Truck} title="No suppliers found" text="Add the distributors you buy from." />}
        columns={[
          { key: "name", label: "Supplier", render: (s) => <span className="flex items-center gap-2 font-medium">{s.name}{!s.active && <StatusBadge status="inactive">Not in use</StatusBadge>}</span> },
          { key: "phone", label: "Phone", render: (s) => s.phone || "-" },
          { key: "licence", label: "Drug licence", render: (s) => s.drugLicenceNo || "-" },
          { key: "gstin", label: "GSTIN", render: (s) => s.gstin || "-" },
          { key: "address", label: "Address", className: "max-w-xs whitespace-normal", render: (s) => s.address || "-" },
          { key: "edit", label: "", align: "right", render: edit },
        ]}
        card={(s) => <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate font-medium">{s.name}</p><p className="truncate text-xs text-muted-foreground">{[s.phone, s.gstin, !s.active && "Not in use"].filter(Boolean).join(", ")}</p></div>{edit(s)}</div>}
      />
      <Pager {...suppliers} />
    </>
  );
}

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("purchases");
  const params = await searchParams;
  const suppliers = params.tab === "suppliers";
  const add = can(me, "purchases", "create");
  return (
    <>
      <PageHeader title="Purchases" description="Every supplier invoice, and the batches it brought in.">
        {add && suppliers && <SupplierForm trigger={<Button size="lg" variant="outline"><Plus />Add supplier</Button>} />}
        {add && <Button size="lg" nativeButton={false} render={<Link href="/pharmacy/purchases/new" />}><Plus />Enter a purchase</Button>}
      </PageHeader>
      <Segmented name="tab" options={[{ value: "purchases", label: "Purchases" }, { value: "suppliers", label: "Suppliers" }]} className="mb-4" />
      {suppliers ? <SupplierList params={params} editable={can(me, "purchases", "update")} /> : <PurchaseList params={params} />}
    </>
  );
}
