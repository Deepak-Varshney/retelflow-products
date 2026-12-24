import type { Metadata } from "next";
import { load } from "@/components/desk/one/load";
import { Paper, PrintNote, RollHead } from "@/components/desk/one/paper";
import { modeName } from "@/components/desk/one/payment-list";
import { amountInWords, patientMeta, phoneText } from "@/components/desk/one/text";
import { Letterhead } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { date, dateTime, money, shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Bill, BillLine, BillPrint } from "@/lib/types";

export const metadata: Metadata = { title: "Bill" };

function totals(bill: Bill): [string, string, boolean?][] {
  const rows: [string, string, boolean?][] = [["Subtotal", money(bill.subtotalPaise)]];
  if (bill.discountPaise) rows.push(["Discount", `- ${money(bill.discountPaise)}`]);
  if (bill.cgstPaise + bill.sgstPaise) rows.push(["CGST", money(bill.cgstPaise)], ["SGST", money(bill.sgstPaise)]);
  if (bill.roundOffPaise) rows.push(["Round off", money(bill.roundOffPaise)]);
  rows.push(["Total", money(bill.totalPaise), true]);
  if (bill.creditedPaise) rows.push(["Credited", `- ${money(bill.creditedPaise)}`]);
  if (bill.depositAppliedPaise) rows.push(["Deposit used", money(bill.depositAppliedPaise)]);
  rows.push(["Received", money(bill.paidPaise - bill.depositAppliedPaise)]);
  if (bill.refundedPaise) rows.push(["Refunded", money(bill.refundedPaise)]);
  rows.push([bill.balancePaise < 0 ? "To be refunded" : "Balance due", money(Math.abs(bill.balancePaise)), true]);
  return rows;
}

function Totals({ bill }: { bill: Bill }) {
  return (
    <dl className="grid gap-0.5 tabular-nums">
      {totals(bill).map(([name, value, strong]) => <div key={name} className={strong ? "flex justify-between gap-4 border-t border-black pt-1 font-semibold" : "flex justify-between gap-4"}><dt>{name}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

const batch = (l: BillLine) => [l.batchNo && `Batch ${l.batchNo}`, l.expiry && `exp. ${l.expiry.slice(5, 7)}/${l.expiry.slice(0, 4)}`, l.creditedQty > 0 && `${l.creditedQty} credited`].filter(Boolean).join(", ");
const paid = (bill: Bill) => bill.payments.filter((p) => p.status === "posted");

export default async function PrintBillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const me = await requireAccess("bills");
  const [{ id }, { size }] = await Promise.all([params, searchParams]);
  const { bill, settings } = await load<BillPrint>(`/bills/${id}/print`);
  const roll = size === "80";
  const name = bill.patient?.name ?? bill.customerName;
  const taxed = bill.cgstPaise + bill.sgstPaise > 0;
  const coded = bill.lines.some((l) => l.hsn);
  const licence = bill.kind === "pharmacy" && settings.drugLicenceNo ? `Drug licence ${settings.drugLicenceNo}` : "";
  const sizes = [{ label: "A4", href: `/print/bill/${id}`, active: !roll }, { label: "80mm", href: `/print/bill/${id}?size=80`, active: roll }];
  const cancelled = bill.status === "cancelled" && <p className="my-2 border-2 border-black py-1 text-center font-semibold">CANCELLED: {bill.cancelReason}</p>;

  if (roll)
    return (
      <Paper size="roll" sizes={sizes}>
        <RollHead org={me.org} settings={settings} />
        {licence && <p className="text-center">{licence}</p>}
        <div className="flex justify-between gap-2 font-semibold"><span>{bill.billNo}</span><span>{date(bill.date)}</span></div>
        <p>{name}{bill.patient && `, ${patientMeta(bill.patient)}`}</p>
        {bill.admission && <p>{bill.admission.ipdNo}</p>}
        {cancelled}
        <ul className="my-2 border-y border-dashed border-black py-1">
          {bill.lines.map((l) => (
            <li key={l._id} className="py-0.5">
              <p>{l.name}</p>
              {batch(l) && <p>{batch(l)}</p>}
              <p className="flex justify-between tabular-nums"><span>{l.qty} x {money(l.unitPaise)}{l.taxPaise > 0 && `, GST ${l.taxRate}%`}</span><span>{money(l.totalPaise)}</span></p>
            </li>
          ))}
        </ul>
        <Totals bill={bill} />
        {paid(bill).map((p) => <p key={p._id} className="mt-1">{p.receiptNo}, {modeName(p.mode)}, {p.kind === "refund" && "refund "}{money(p.amountPaise)}</p>)}
        <PrintNote text={settings.printFooter} />
      </Paper>
    );

  const cell = "border-b px-2 py-1.5 align-top";
  const right = `${cell} text-right tabular-nums whitespace-nowrap`;
  return (
    <Paper size="a4" sizes={sizes}>
      <Letterhead org={me.org} title={taxed ? "Tax invoice" : "Bill"}>
        <p className="font-semibold">{bill.billNo}</p>
        <p>{date(bill.date)}</p>
      </Letterhead>
      {settings.printHeader && <p className="mb-3 text-xs whitespace-pre-line">{settings.printHeader}</p>}
      <div className="mb-4 flex justify-between gap-6">
        <div>
          <p className="font-semibold">{name}</p>
          {bill.patient && <p>{patientMeta(bill.patient)}</p>}
          {bill.patient?.phone && <p>{phoneText(bill.patient.phone)}</p>}
        </div>
        <div className="text-right text-xs">
          {bill.admission && <p>Admission {bill.admission.ipdNo}</p>}
          {settings.registrationNo && <p>Hospital reg. no. {settings.registrationNo}</p>}
          {licence && <p>{licence}</p>}
        </div>
      </div>
      {cancelled}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-y border-black text-left text-xs">
              <th className="px-2 py-1.5">Item</th>
              {coded && <th className="px-2 py-1.5">HSN/SAC</th>}
              <th className="px-2 py-1.5 text-right">Qty</th>
              <th className="px-2 py-1.5 text-right">Rate</th>
              {bill.discountPaise > 0 && <th className="px-2 py-1.5 text-right">Discount</th>}
              {taxed && <th className="px-2 py-1.5 text-right">Taxable</th>}
              {taxed && <th className="px-2 py-1.5 text-right">GST</th>}
              <th className="px-2 py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((l) => (
              <tr key={l._id} className="break-inside-avoid">
                <td className={cell}>{l.name}{batch(l) && <span className="block text-xs">{batch(l)}</span>}</td>
                {coded && <td className={cell}>{l.hsn}</td>}
                <td className={right}>{l.qty}</td>
                <td className={right}>{money(l.unitPaise)}</td>
                {bill.discountPaise > 0 && <td className={right}>{l.discountPaise ? money(l.discountPaise) : ""}</td>}
                {taxed && <td className={right}>{money(l.taxablePaise)}</td>}
                {taxed && <td className={right}>{l.taxPaise ? `${money(l.taxPaise)} (${l.taxRate}%)` : "Nil"}</td>}
                <td className={right}>{money(l.totalPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-6 break-inside-avoid">
        <div className="min-w-0 flex-1 text-xs">
          <p className="mb-2">{amountInWords(bill.totalPaise)}</p>
          {paid(bill).map((p) => <p key={p._id}>{p.receiptNo}, {dateTime(p.at)}, {modeName(p.mode)}{p.reference && ` (${p.reference})`}, {p.kind === "refund" && "refund "}{money(p.amountPaise)}</p>)}
          {bill.credits.map((c) => <p key={c._id}>{c.creditNo}, {shortDate(c.at)}, credited {money(c.amountPaise)}, {c.reason}</p>)}
        </div>
        <div className="w-64"><Totals bill={bill} /></div>
      </div>
      <div className="mt-12 flex justify-between text-xs"><span>Prepared by {bill.by.name}</span><span className="border-t border-black px-6 pt-1">Authorised signature</span></div>
      <PrintNote text={settings.printFooter} />
    </Paper>
  );
}
