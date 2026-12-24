import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiData } from "@/api/base";
import { Fact, loadInstitution, PaperPage } from "@/components/desk/two/paper";
import { say } from "@/components/desk/two/shared";
import { amountInWords } from "@/components/desk/two/words";
import { Letterhead } from "@/components/kit";
import type { Org } from "@/lib/base-types";
import { date, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Receipt } from "@/lib/types";

export const metadata: Metadata = { title: "Fee receipt" };

const ROWS = 6;

/** Half an A4 page holds six invoices. Any more are added up on one line, so the total still matches. */
function linesOf(receipt: Receipt) {
  const rows = receipt.allocations.map((a) => ({ key: a.invoice, title: a.title, number: a.invoiceNumber, principal: a.principalPaise, late: a.lateFeePaise }));
  if (rows.length <= ROWS) return rows;
  const rest = rows.slice(ROWS - 1);
  return [...rows.slice(0, ROWS - 1), { key: "rest", title: `${rest.length} more invoices`, number: "", principal: rest.reduce((n, r) => n + r.principal, 0), late: rest.reduce((n, r) => n + r.late, 0) }];
}

function Copy({ receipt: r, org, whose, cancelled }: { receipt: Receipt; org: React.ComponentProps<typeof Letterhead>["org"]; whose: string; cancelled: boolean }) {
  const lines = linesOf(r);
  const late = lines.some((l) => l.late > 0);
  return (
    <section className="relative flex flex-col overflow-hidden py-5 text-[0.78rem] leading-snug print:h-[134mm] print:py-0">
      <Letterhead org={org} title="Fee receipt"><p className="text-xs text-muted-foreground">{whose}</p></Letterhead>
      <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2 print:grid-cols-2">
        <Fact label="Receipt no.">{r.number}</Fact>
        <Fact label="Date">{date(r.paidOn)}</Fact>
        <Fact label="Student">{r.student.name}</Fact>
        <Fact label="Admission no.">{r.student.admissionNo}</Fact>
        <Fact label="Class">{[r.student.section?.label, r.student.rollNo !== null && `Roll no. ${r.student.rollNo}`].filter(Boolean).join(", ")}</Fact>
        <Fact label="Guardian">{r.guardianName}</Fact>
      </dl>
      <table className="mt-3 w-full border-collapse [&_td]:border-b [&_td]:py-1 [&_th]:border-y [&_th]:border-foreground/60 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold">
        <thead><tr><th>Towards</th><th>Invoice</th>{late && <><th className="!text-right">Fee</th><th className="!text-right">Late fee</th></>}<th className="!text-right">Amount</th></tr></thead>
        <tbody className="tabular-nums">
          {lines.map((l) => <tr key={l.key}><td className="pr-2">{l.title}</td><td className="pr-2">{l.number}</td>{late && <><td className="text-right">{money(l.principal)}</td><td className="text-right">{l.late ? money(l.late) : "-"}</td></>}<td className="text-right">{money(l.principal + l.late)}</td></tr>)}
        </tbody>
      </table>
      <div className="mt-2 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <p>{amountInWords(r.amountPaise)}</p>
          <p className="mt-1 text-muted-foreground">Paid by {say(r.mode)}{r.reference && `, reference ${r.reference}`}. {r.balanceAfterPaise > 0 ? `Balance after this payment ${money(r.balanceAfterPaise)}.` : "No balance left after this payment."}</p>
        </div>
        <p className="shrink-0 font-display text-xl font-semibold tabular-nums">{money(r.amountPaise)}</p>
      </div>
      <div className="mt-auto flex items-end justify-between gap-6 pt-8 text-xs">
        <p className="line-clamp-3 max-w-[60%] text-muted-foreground">{r.footer}</p>
        <div className="w-44 border-t border-foreground pt-1 text-center"><p className="font-medium">{r.collectedBy}</p><p className="text-muted-foreground">Received by</p></div>
      </div>
      {cancelled && (
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center text-destructive">
          <p className="-rotate-12 border-4 border-destructive px-6 py-1 font-display text-4xl font-bold">CANCELLED</p>
          {r.cancelReason && <p className="mt-6 bg-card px-2 text-sm">{r.cancelReason}</p>}
        </div>
      )}
    </section>
  );
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("payments"), params]);
  const [receipt, institution] = await Promise.all([apiData<Receipt | null>(`/receipts/${encodeURIComponent(id)}`, null), loadInstitution()]);
  if (!receipt) notFound();
  if (receipt.status === "processing" || receipt.status === "failed")
    return <PaperPage><p className="py-20 text-center">{receipt.status === "failed" ? "This payment was not recorded, so it has no receipt." : "This payment is still being recorded. Open it again in a minute."}</p></PaperPage>;
  // The institution address is one line that already has the city and state in it.
  const org: Pick<Org, "name" | "address" | "city" | "state" | "pincode" | "phone" | "email" | "gstin" | "logoUrl"> = institution?.address
    ? { name: institution.name || me.org.name, address: institution.address, phone: institution.phone || me.org.phone, email: institution.email || me.org.email, gstin: me.org.gstin, logoUrl: me.org.logoUrl }
    : me.org;
  const copy = { receipt, org, cancelled: receipt.status === "cancelled" };
  return (
    <PaperPage label="Print receipt">
      <article className="print-sheet border bg-card px-5 shadow-sm sm:px-10">
        <Copy {...copy} whose="Family copy" />
        <div className="border-t border-dashed border-muted-foreground" />
        <div className="print:h-[4mm]" />
        <Copy {...copy} whose="Office copy" />
      </article>
    </PaperPage>
  );
}
