import type { Metadata } from "next";
import { Plus, Tags } from "lucide-react";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { ServiceForm } from "@/components/desk/two/service-form";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { label, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { SERVICE_GROUPS, type Service } from "@/lib/types";

export const metadata: Metadata = { title: "Price list" };

export default async function ServicesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("services");
  const params = await searchParams;
  const services = await load<Paged<Service>>("/services", { q: params.q, group: params.group, active: params.active, page: params.page });
  const edit = (s: Service) => can(me, "services", "update") && <ServiceForm service={s} trigger={<Button size="sm" variant="ghost">Edit</Button>} />;
  const off = (s: Service) => !s.active && <StatusBadge status="inactive">Not on the list</StatusBadge>;
  return (
    <>
      <PageHeader title="Price list" description="Procedures, nursing and other charges. Doctor fees, tests, beds and medicines have their own pages.">
        {can(me, "services", "create") && <ServiceForm trigger={<Button size="lg"><Plus />Add service</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Name or code" />
        <FilterSelect name="group" label="All groups" options={SERVICE_GROUPS.map((g) => ({ value: g, label: label(g) }))} />
        <FilterSelect name="active" label="Any status" options={[{ value: "true", label: "On the list" }, { value: "false", label: "Not on the list" }]} />
      </div>
      <DataList
        rows={services.items}
        empty={<EmptyState icon={Tags} title="No services found" text="Change the filters or add a service." />}
        columns={[
          { key: "name", label: "Service", render: (s) => <span className="flex items-center gap-2 font-medium">{s.name}{off(s)}</span> },
          { key: "code", label: "Code", render: (s) => s.code },
          { key: "group", label: "Group", render: (s) => label(s.group) },
          { key: "tax", label: "GST", align: "right", render: (s) => (s.taxRate ? `${s.taxRate}%` : "Exempt") },
          { key: "price", label: "Price", align: "right", render: (s) => <span className="font-medium">{money(s.pricePaise)}</span> },
          { key: "edit", label: "", align: "right", render: edit },
        ]}
        card={(s) => <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium">{s.name}{off(s)}</p><p className="text-xs text-muted-foreground">{s.code}, {label(s.group)}{s.taxRate > 0 && `, GST ${s.taxRate}%`}</p></div><div className="flex shrink-0 items-center gap-1"><span className="font-medium tabular-nums">{money(s.pricePaise)}</span>{edit(s)}</div></div>}
      />
      <Pager {...services} />
    </>
  );
}
