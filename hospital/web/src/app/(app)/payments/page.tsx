import type { Metadata } from "next";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { apiData } from "@/api/base";
import { PrintPageButton } from "@/components/desk/one/controls";
import { EMPTY, load } from "@/components/desk/one/load";
import { modeName } from "@/components/desk/one/payment-list";
import { dayRange } from "@/components/desk/one/text";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, StatusBadge } from "@/components/kit";
import type { Paged, Params, User } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, label, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { PAYMENT_KINDS, PAYMENT_MODES, PAYMENT_STATUSES, type CollectionReport, type Payment } from "@/lib/types";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("payments");
  const params = await searchParams;
  const { from, to } = dayRange(params.from, params.to, todayIST());
  const [payments, report, users] = await Promise.all([
    load<Paged<Payment>>("/payments", { kind: params.kind, mode: params.mode, status: params.status, user: params.user, from, to, page: params.page }),
    apiData<CollectionReport | null>("/reports/collections", null, { from, to }),
    can(me, "users") ? apiData<Paged<User>>("/users", { ...EMPTY }, { limit: 100 }) : { items: [] as User[] },
  ]);
  const paidFor = (p: Payment) => (p.bill ? { href: `/bills/${p.bill._id}`, text: p.bill.billNo } : p.admission ? { href: `/admissions/${p.admission._id}`, text: p.admission.ipdNo } : null);
  const amount = (p: Payment) => <span className={p.status === "failed" ? "text-muted-foreground line-through" : undefined}>{p.kind === "refund" && "- "}{money(p.amountPaise)}</span>;
  const print = (p: Payment) => p.status === "posted" && <PrintPageButton path={`/print/receipt/${p._id}`} label={`Print receipt ${p.receiptNo}`} variant="ghost" iconOnly />;

  return (
    <>
      <PageHeader title="Payments" description={from === to ? date(from) : `${date(from)} to ${date(to)}`} />
      {report && (
        <section aria-label="Totals for these dates" className="mb-4 rounded-xl border bg-card px-4 py-3 lg:px-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:flex lg:gap-x-10">
            <div><dt className="text-xs text-muted-foreground">{can(me, "reports") ? "Net collected" : "Net collected by you"}</dt><dd className="font-display text-xl font-semibold tabular-nums">{money(report.netPaise)}</dd></div>
            {report.byMode.map((m) => <div key={m.mode}><dt className="text-xs text-muted-foreground">{modeName(m.mode)}</dt><dd className="font-medium tabular-nums lg:leading-7">{money(m.netPaise)}</dd></div>)}
            <div><dt className="text-xs text-muted-foreground">Given back</dt><dd className="font-medium tabular-nums lg:leading-7">{money(report.refundedPaise)}</dd></div>
          </dl>
        </section>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <DateFilter name="from" label="From" fallback={from} />
        <span className="text-sm text-muted-foreground">to</span>
        <DateFilter name="to" label="To" fallback={to} />
        <FilterSelect name="kind" label="All kinds" options={PAYMENT_KINDS.map((k) => ({ value: k, label: label(k) }))} />
        <FilterSelect name="mode" label="Any mode" options={PAYMENT_MODES.map((m) => ({ value: m, label: modeName(m) }))} />
        <FilterSelect name="status" label="Any status" options={PAYMENT_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
        {users.items.length > 0 && <FilterSelect name="user" label="Everyone" options={users.items.map((u) => ({ value: u._id, label: u.name }))} />}
      </div>
      <DataList
        rows={payments.items}
        empty={<EmptyState icon={Wallet} title="No payments here" text="Change the dates or filters to see more." />}
        columns={[
          { key: "no", label: "Receipt", render: (p) => p.receiptNo, className: "tabular-nums" },
          { key: "who", label: "Patient", render: (p) => p.patientName },
          { key: "for", label: "For", render: (p) => { const link = paidFor(p); return <>{label(p.kind)}{link && <Link href={link.href} className="ml-2 text-brand hover:underline">{link.text}</Link>}</>; } },
          { key: "mode", label: "Mode", render: (p) => <>{modeName(p.mode)}{p.reference && <span className="block text-xs text-muted-foreground">{p.reference}</span>}</> },
          { key: "at", label: "Time", render: (p) => <>{dateTime(p.at)}<span className="block text-xs text-muted-foreground">{p.by.name}</span></> },
          { key: "amount", label: "Amount", align: "right", render: amount },
          { key: "state", label: "", align: "right", render: (p) => print(p) || <StatusBadge status={p.status} /> },
        ]}
        card={(p) => {
          const link = paidFor(p);
          return (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.patientName}</p>
                <p className="truncate text-xs text-muted-foreground">{p.receiptNo}, {label(p.kind)}, {modeName(p.mode)}</p>
                <p className="truncate text-xs text-muted-foreground">{dateTime(p.at)}{link && <>, <Link href={link.href} className="font-medium text-brand">{link.text}</Link></>}</p>
              </div>
              <span className="text-sm font-semibold tabular-nums">{amount(p)}</span>
              {print(p) || <StatusBadge status={p.status} />}
            </div>
          );
        }}
      />
      <Pager {...payments} />
    </>
  );
}
