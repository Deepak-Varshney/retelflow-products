import Link from "next/link";
import { ChevronDown, Clock, Receipt, WalletCards } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Problem } from "@/components/mobile/problem";
import { Block, RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { dueText, say } from "@/components/mobile/say";
import type { Paged } from "@/lib/base-types";
import { date, money, shortDate, todayIST } from "@/lib/format";
import type { FeeAccount, Invoice, PaymentClaim, StudentRef } from "@/lib/types";
import { PayByUpi } from "./pay-by-upi";

export async function FeesScreen({ student, mayClaim, school }: { student: StudentRef; mayClaim: boolean; school: string }) {
  const [result, claims] = await Promise.all([api<FeeAccount>(`/fees/account/${student._id}`), api<Paged<PaymentClaim>>("/claims", { query: { status: "rejected", limit: 50 } })]);
  if (!result.success) return <Problem title="Fees did not load" message={result.message} />;
  const account = result.data;
  const today = todayIST();
  const waiting = account.pendingClaims;
  const waitingPaise = waiting.reduce((sum, c) => sum + c.amountPaise, 0);
  const rejected = claims.success ? claims.data.items.filter((c) => c.student._id === student._id).slice(0, 2) : [];
  const live = account.invoices.filter((i) => i.status !== "cancelled");
  const open = live.filter((i) => i.balancePaise > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const paid = live.filter((i) => i.balancePaise <= 0).sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const receipts = account.receipts.filter((r) => r.status === "posted" || r.status === "cancelled");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="grid gap-6">
        <section className="rounded-2xl border bg-card p-4 sm:p-5">
          <p className="text-sm text-muted-foreground">{account.balancePaise > 0 ? "To pay now" : "Fees"}</p>
          <p className="font-display text-[2.5rem] leading-none font-bold tabular-nums">{account.balancePaise > 0 ? money(account.balancePaise) : "Nothing due"}</p>
          {account.overduePaise > 0 && <p className="mt-1.5 text-sm font-medium text-destructive tabular-nums">{money(account.overduePaise)} is past its due date</p>}
          {waiting.map((c) => (
            <p key={c._id} className="mt-3 flex items-start gap-2 rounded-lg bg-marker/25 px-3 py-2.5 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{money(c.amountPaise)}, UTR {c.utr}. Waiting for the accounts office to confirm.</span>
            </p>
          ))}
          {rejected.map((c) => (
            <p key={c._id} className="mt-3 rounded-lg bg-destructive/8 px-3 py-2.5 text-sm break-words">
              <span className="font-medium text-destructive">{money(c.amountPaise)}, UTR {c.utr} was not confirmed.</span> {c.rejectReason}
            </p>
          ))}
          {account.balancePaise > 0 &&
            (account.upi ? (
              <PayByUpi account={{ balancePaise: account.balancePaise, overduePaise: account.overduePaise, upi: account.upi, student: account.student }} waitingPaise={waitingPaise} mayClaim={mayClaim} school={school} today={today} />
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">Pay at the school accounts office. The receipt shows here afterwards.</p>
            ))}
        </section>

        {live.length ? (
          <RuledPage>
            {[...open, ...paid].map((invoice) => <InvoiceRow key={invoice._id} invoice={invoice} today={today} />)}
          </RuledPage>
        ) : (
          <div className="rounded-xl border bg-card"><EmptyState icon={WalletCards} title="No fee bills yet" text="Bills show here when the school sends them." /></div>
        )}
      </div>

      <Block title="Receipts">
        {receipts.length ? (
          receipts.map((r) => (
            <Link key={r._id} href={`/print/receipt/${r._id}`} className="flex min-h-14 items-center gap-3 border-b border-rule px-4 py-2.5 transition-colors duration-150 last:border-b-0 active:bg-muted lg:hover:bg-muted/50">
              <Two top={<span className="tabular-nums">{money(r.amountPaise)}</span>} bottom={`${date(r.paidOn)}, ${say(r.mode)}. ${r.number}`} />
              {r.status === "cancelled" ? <StatusBadge status="cancelled" /> : <Receipt className="size-4 shrink-0 text-muted-foreground" />}
            </Link>
          ))
        ) : (
          <EmptyState icon={Receipt} title="No receipts yet" text="A receipt shows here as soon as the office records a payment." />
        )}
      </Block>
    </div>
  );
}

/** A bill that opens to its lines without leaving the page. */
function InvoiceRow({ invoice, today }: { invoice: Invoice; today: string }) {
  const lateFee = invoice.lateFeeDuePaise + invoice.lateFeePaidPaise;
  return (
    <details className="group/bill border-b border-rule last:border-b-0">
      <summary className="cursor-pointer list-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <RuledRow mark={shortDate(invoice.dueDate)} className="[&>span:last-child]:border-b-0">
          <Two top={invoice.title} bottom={invoice.balancePaise > 0 ? dueText(invoice.dueDate, today) : "Paid in full"} />
          <span className="shrink-0 text-right">
            <span className="block font-medium tabular-nums">{money(invoice.balancePaise > 0 ? invoice.balancePaise : invoice.netPaise)}</span>
            <StatusBadge status={invoice.status} className="mt-1" />
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/bill:rotate-180" />
        </RuledRow>
      </summary>
      <div className="flex">
        <span className="w-14 shrink-0 border-r border-margin sm:w-16" />
        <dl className="step-in grid flex-1 gap-1.5 py-1 pr-4 pb-4 pl-3.5 text-sm [--from:0rem]">
          {invoice.lines.map((l, i) => <Money key={i} label={l.name} paise={l.amountPaise} />)}
          {invoice.concessionPaise > 0 && <Money label="Concession" paise={-invoice.concessionPaise} />}
          {lateFee > 0 && <Money label="Late fee" paise={lateFee} />}
          {invoice.paidPaise + invoice.lateFeePaidPaise > 0 && <Money label="Paid" paise={-(invoice.paidPaise + invoice.lateFeePaidPaise)} />}
          <div className="flex justify-between gap-3 border-t border-rule pt-1.5 font-medium"><dt>Balance</dt><dd className="tabular-nums">{money(invoice.balancePaise)}</dd></div>
          <p className="text-xs text-muted-foreground">Bill {invoice.number}</p>
        </dl>
      </div>
    </details>
  );
}

const Money = ({ label, paise }: { label: string; paise: number }) => <div className="flex justify-between gap-3"><dt className="min-w-0 break-words text-muted-foreground">{label}</dt><dd className="shrink-0 tabular-nums">{money(paise)}</dd></div>;
