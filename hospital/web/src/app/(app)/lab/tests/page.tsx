import type { Metadata } from "next";
import { FlaskConical, Plus } from "lucide-react";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { LabTestEditor } from "@/components/desk/two/lab-test-editor";
import { load } from "@/components/desk/two/load";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { LabTest } from "@/lib/types";

export const metadata: Metadata = { title: "Lab tests" };

export default async function LabTestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("lab-tests");
  const params = await searchParams;
  const tests = await load<Paged<LabTest>>("/lab-tests", { q: params.q, active: params.active, page: params.page });
  const edit = (t: LabTest) => can(me, "lab-tests", "update") && <LabTestEditor test={t} trigger={<Button size="sm" variant="ghost">Edit</Button>} />;
  const off = (t: LabTest) => !t.active && <StatusBadge status="inactive">Not offered</StatusBadge>;
  return (
    <>
      <PageHeader title="Lab tests" description="Prices, samples and the ranges printed on reports.">
        {can(me, "lab-tests", "create") && <LabTestEditor trigger={<Button size="lg"><Plus />Add test</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Test name or code" />
        <FilterSelect name="active" label="All tests" options={[{ value: "true", label: "Offered" }, { value: "false", label: "Not offered" }]} />
      </div>
      <DataList
        rows={tests.items}
        empty={<EmptyState icon={FlaskConical} title="No tests found" text="Change the search or add a test." />}
        columns={[
          { key: "name", label: "Test", render: (t) => <span className="flex items-center gap-2 font-medium">{t.name}{off(t)}</span> },
          { key: "code", label: "Code", render: (t) => t.code },
          { key: "sample", label: "Sample", render: (t) => t.sampleType },
          { key: "dept", label: "Department", render: (t) => t.department || "-" },
          { key: "params", label: "Results", className: "max-w-sm whitespace-normal", render: (t) => <span className="line-clamp-2 text-muted-foreground">{t.parameters.map((p) => p.name).join(", ")}</span> },
          { key: "price", label: "Price", align: "right", render: (t) => <span className="font-medium">{money(t.pricePaise)}</span> },
          { key: "edit", label: "", align: "right", render: edit },
        ]}
        card={(t) => <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium">{t.name}{off(t)}</p><p className="text-xs text-muted-foreground">{t.code}, {t.sampleType}, {t.parameters.length} {t.parameters.length === 1 ? "result" : "results"}</p></div><div className="flex shrink-0 items-center gap-1"><span className="font-medium tabular-nums">{money(t.pricePaise)}</span>{edit(t)}</div></div>}
      />
      <Pager {...tests} />
    </>
  );
}
