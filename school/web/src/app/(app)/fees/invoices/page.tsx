import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { apiData } from "@/api/base";
import { loadSetup, sectionOptions } from "@/components/desk/two/filters";
import { BillDialog, InvoiceDialog } from "@/components/desk/two/invoice-dialogs";
import { options, Status, StudentLine } from "@/components/desk/two/shared";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { INVOICE_STATUSES, type FeeHead, type Invoice } from "@/lib/types";

export const metadata: Metadata = { title: "Invoices" };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("fees");
  const { q, section, status, student, page } = await searchParams;
  const canBill = can(me, "fees", "create");
  const [invoices, setup, fees] = await Promise.all([
    apiData<Paged<Invoice>>("/fees/invoices", { items: [], total: 0, page: 1, limit: 25 }, { q, section, status, student, page }),
    loadSetup(),
    canBill ? apiData<{ heads: FeeHead[] }>("/fees/setup", { heads: [] }) : { heads: [] },
  ]);
  const rights = { cancel: can(me, "fees", "delete"), waive: can(me, "payments", "update"), collect: can(me, "payments", "create") };
  const number = (i: Invoice) => <InvoiceDialog invoice={i} rights={rights} />;

  return (
    <>
      <PageHeader title="Invoices" description="Open an invoice number to see its lines, waive a late fee or cancel it.">
        {canBill && <BillDialog heads={fees.heads.filter((h) => h.active)} today={todayIST()} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Student or invoice number" />
        <FilterSelect name="section" label="All classes" options={sectionOptions(setup)} />
        <FilterSelect name="status" label="Any status" options={options(INVOICE_STATUSES)} />
      </div>
      <DataList
        rows={invoices.items}
        empty={<EmptyState icon={FileText} title="No invoices found" text="Change the filters, or bill an installment from Fee structures." />}
        columns={[
          { key: "number", label: "Invoice", render: (i) => <>{number(i)}<span className="block text-xs text-muted-foreground">{i.title}</span></> },
          { key: "student", label: "Student", render: (i) => <StudentLine student={i.student} /> },
          { key: "due", label: "Due date", render: (i) => date(i.dueDate) },
          { key: "status", label: "Status", render: (i) => <Status value={i.status} /> },
          { key: "net", label: "Total", align: "right", render: (i) => money(i.netPaise) },
          { key: "late", label: "Late fee", align: "right", render: (i) => (i.lateFeeDuePaise ? money(i.lateFeeDuePaise) : "-") },
          { key: "balance", label: "Balance", align: "right", render: (i) => <span className="font-medium">{money(i.balancePaise)}</span> },
        ]}
        card={(i) => (
          <>
            <div className="flex items-start justify-between gap-3"><StudentLine student={i.student} /><span className="shrink-0 text-right"><span className="block font-medium tabular-nums">{money(i.balancePaise)}</span><span className="text-xs text-muted-foreground">of {money(i.netPaise)}</span></span></div>
            <p className="mt-1 text-xs text-muted-foreground">{i.title}, due {date(i.dueDate)}</p>
            <div className="flex items-center justify-between gap-3 text-sm">{number(i)}<Status value={i.status} /></div>
          </>
        )}
      />
      <Pager {...invoices} />
    </>
  );
}
