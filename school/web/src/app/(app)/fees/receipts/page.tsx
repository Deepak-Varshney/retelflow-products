import type { Metadata } from "next";
import Link from "next/link";
import { Printer, ReceiptText } from "lucide-react";
import { cancelReceipt } from "@/actions/desk-collect";
import { apiData } from "@/api/base";
import { ReasonDialog } from "@/components/desk/two/reason-dialog";
import { options, say, Status, StudentLine } from "@/components/desk/two/shared";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, SearchInput } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { PAYMENT_MODES, type ReceiptRow } from "@/lib/types";

export const metadata: Metadata = { title: "Receipts" };

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("payments");
  const { q, mode, from, to, status, page } = await searchParams;
  const receipts = await apiData<Paged<ReceiptRow>>("/receipts", { items: [], total: 0, page: 1, limit: 25 }, { q, mode, from, to, status, page });
  const print = (r: ReceiptRow) => <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/receipt/${r._id}`} />}><Printer />Print</Button>;
  const cancel = (r: ReceiptRow) =>
    can(me, "payments", "delete") && r.status === "posted" && (
      <ReasonDialog trigger={<Button variant="ghost" size="sm" className="text-destructive">Cancel</Button>} title={`Cancel receipt ${r.number}?`} description={`${money(r.amountPaise)} from ${r.student.name} will be due again. The receipt number stays used.`} action={cancelReceipt.bind(null, r._id)} submitLabel="Cancel receipt" />
    );
  return (
    <>
      <PageHeader title="Receipts" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Student or receipt number" />
        <FilterSelect name="mode" label="Any payment mode" options={options(PAYMENT_MODES)} />
        <FilterSelect name="status" label="Any status" options={options(["posted", "cancelled"])} />
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><DateFilter name="from" label="From" />to<DateFilter name="to" label="To" /></div>
      </div>
      <DataList
        rows={receipts.items}
        empty={<EmptyState icon={ReceiptText} title="No receipts found" text="Change the dates or the search." />}
        columns={[
          { key: "number", label: "Receipt", render: (r) => <Link href={`/print/receipt/${r._id}`} className="font-medium hover:underline">{r.number || "Not numbered"}</Link> },
          { key: "date", label: "Received on", render: (r) => date(r.paidOn) },
          { key: "student", label: "Student", render: (r) => <StudentLine student={r.student} /> },
          { key: "mode", label: "Paid by", render: (r) => <>{say(r.mode)}{r.reference && <span className="block text-xs text-muted-foreground">{r.reference}</span>}</> },
          { key: "by", label: "Collected by", render: (r) => r.collectedBy },
          { key: "amount", label: "Amount", align: "right", render: (r) => <span className={r.status === "posted" ? "font-medium" : "text-muted-foreground line-through"}>{money(r.amountPaise)}</span> },
          { key: "status", label: "", render: (r) => r.status !== "posted" && <Status value={r.status} /> },
          { key: "do", label: "", align: "right", render: (r) => <span className="inline-flex gap-1">{cancel(r)}{print(r)}</span> },
        ]}
        card={(r) => (
          <>
            <div className="flex items-start justify-between gap-3"><StudentLine student={r.student} /><span className="shrink-0 font-medium tabular-nums">{money(r.amountPaise)}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{r.number}, {date(r.paidOn)}, {say(r.mode)}{r.reference && ` ${r.reference}`}</p>
            <div className="mt-2 flex items-center justify-end gap-2">{r.status !== "posted" && <span className="mr-auto"><Status value={r.status} /></span>}{cancel(r)}{print(r)}</div>
          </>
        )}
      />
      <Pager {...receipts} />
    </>
  );
}
