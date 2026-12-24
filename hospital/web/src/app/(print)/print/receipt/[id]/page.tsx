import type { Metadata } from "next";
import { load } from "@/components/desk/one/load";
import { Paper, PrintNote, RollHead } from "@/components/desk/one/paper";
import { modeName } from "@/components/desk/one/payment-list";
import { amountInWords } from "@/components/desk/one/text";
import { Letterhead } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Payment, ReceiptPrint } from "@/lib/types";

export const metadata: Metadata = { title: "Receipt" };

const TITLE: Record<Payment["kind"], string> = { payment: "Payment receipt", deposit: "Deposit receipt", refund: "Refund voucher" };

/** 80mm unless A4 is asked for: receipts are printed at the counter. */
export default async function PrintReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const me = await requireAccess("payments");
  const [{ id }, { size }] = await Promise.all([params, searchParams]);
  const { payment, settings } = await load<ReceiptPrint>(`/payments/${id}/print`);
  const a4 = size === "a4";
  const rows: [string, string][] = [
    [payment.kind === "refund" ? "Paid to" : "Received from", payment.patientName],
    ["Against", payment.bill ? `Bill ${payment.bill.billNo}` : payment.admission ? `Admission ${payment.admission.ipdNo}` : "-"],
    ["Mode", [modeName(payment.mode), payment.reference].filter(Boolean).join(", ")],
    ["Date", dateTime(payment.at)],
    ...(payment.reason ? [["Reason", payment.reason] as [string, string]] : []),
    [payment.kind === "refund" ? "Paid by" : "Received by", payment.by.name],
  ];
  const body = (
    <>
      {payment.status !== "posted" && <p className="mb-2 border-2 border-black py-1 text-center font-semibold">NOT A VALID RECEIPT: payment {payment.status}</p>}
      <p className={a4 ? "font-display text-3xl font-semibold tabular-nums" : "py-1 text-center font-display text-2xl font-semibold tabular-nums"}>{money(payment.amountPaise)}</p>
      <p className={a4 ? "mb-4" : "mb-2 text-center"}>{amountInWords(payment.amountPaise)}</p>
      <dl className="grid gap-1 border-t border-dashed border-black pt-2">
        {rows.map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt className="shrink-0">{name}</dt><dd className="text-right font-medium break-words">{value}</dd></div>)}
      </dl>
    </>
  );
  return (
    <Paper size={a4 ? "a4" : "roll"} sizes={[{ label: "80mm", href: `/print/receipt/${id}`, active: !a4 }, { label: "A4", href: `/print/receipt/${id}?size=a4`, active: a4 }]}>
      {a4 ? (
        <>
          <Letterhead org={me.org} title={TITLE[payment.kind]}><p className="font-semibold">{payment.receiptNo}</p>{settings.registrationNo && <p className="text-xs">Reg. no. {settings.registrationNo}</p>}</Letterhead>
          {body}
          <div className="mt-14 text-right text-xs"><span className="border-t border-black px-6 pt-1">Signature</span></div>
        </>
      ) : (
        <>
          <RollHead org={me.org} settings={settings} />
          <p className="flex justify-between font-semibold"><span>{TITLE[payment.kind]}</span><span>{payment.receiptNo}</span></p>
          {body}
        </>
      )}
      <PrintNote text={settings.printFooter} />
    </Paper>
  );
}
