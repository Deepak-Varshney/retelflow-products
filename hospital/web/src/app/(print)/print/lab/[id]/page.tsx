import type { Metadata } from "next";
import { api } from "@/api/base";
import { EmptyState, Letterhead, PrintButton } from "@/components/kit";
import { FLAG_TEXT, isOut, rangeText } from "@/components/desk/two/lab-bits";
import { dateTime, label } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { LabReportPrint } from "@/lib/types";

export const metadata: Metadata = { title: "Lab report" };

export default async function LabPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("lab-results"), params]);
  const result = await api<LabReportPrint>(`/lab-orders/${id}/print`);
  if (!result.success) return <EmptyState title="This report cannot be printed" text={result.message} />;
  const { order, settings } = result.data;
  const revision = order.revisions.at(-1);
  const facts = [
    ["Patient", `${order.patient.name}, ${order.patient.age}, ${label(order.patient.sex)}`],
    ["UHID", order.patient.uhid],
    ["Asked by", order.doctor?.name || order.referredBy || "Self"],
    ["Sample", [order.sampleNo, order.collectedAt && dateTime(order.collectedAt)].filter(Boolean).join(", ")],
    ["Order", `${order.orderNo}, ${dateTime(order.orderedAt)}`],
    ["Reported", dateTime(order.verifiedAt)],
  ];
  return (
    <div className="print-sheet">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      {settings.printHeader && <p className="mb-2 text-center text-xs whitespace-pre-line">{settings.printHeader}</p>}
      <Letterhead org={me.org} title={revision ? "Lab report (Revised)" : "Lab report"}>{settings.registrationNo && <p className="text-xs">Reg. {settings.registrationNo}</p>}</Letterhead>
      <dl className="mb-5 grid grid-cols-2 gap-x-8 gap-y-1.5 text-sm">{facts.map(([name, value]) => <div key={name} className="grid grid-cols-[5rem_1fr] gap-2"><dt className="text-muted-foreground">{name}</dt><dd className="font-medium break-words">{value}</dd></div>)}</dl>
      {revision && <p className="mb-4 border px-3 py-2 text-sm"><strong>Revised report.</strong> It replaces the earlier one. Reason: {revision.reason} ({dateTime(revision.at)})</p>}
      {order.tests.map((t) => (
        <section key={t.test} className="mb-5 break-inside-avoid">
          <h2 className="mb-1 text-base font-semibold">{t.name}</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-y text-left text-xs">{["Result", "Value", "Unit", "Range", "Flag"].map((h) => <th key={h} className="py-1.5 pr-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {t.results.map((r) => (
                <tr key={r.key} className="border-b align-top">
                  <td className="w-2/5 py-1.5 pr-2">{r.name}</td>
                  <td className={isOut(r.flag) ? "py-1.5 pr-2 font-bold tabular-nums" : "py-1.5 pr-2 tabular-nums"}>{r.value ?? "-"}</td>
                  <td className="py-1.5 pr-2">{r.value !== "Not done" && r.unit}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{rangeText(r)}</td>
                  <td className="py-1.5 font-semibold">{r.flag && r.flag !== "normal" ? FLAG_TEXT[r.flag] : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {order.comment && <p className="mb-6 text-sm whitespace-pre-line"><strong>Comment:</strong> {order.comment}</p>}
      <div className="mt-10 flex break-inside-avoid justify-between gap-8 text-sm">
        <p className="text-xs text-muted-foreground">{order.resultedBy && `Results entered by ${order.resultedBy.name}`}</p>
        <div className="text-right"><p className="font-semibold">{order.verifiedBy?.name}</p><p className="text-xs">Verified {dateTime(order.verifiedAt)}</p></div>
      </div>
      <footer className="mt-8 border-t pt-3 text-center text-xs text-muted-foreground"><p>These results are for the treating doctor to interpret.</p>{settings.printFooter && <p className="whitespace-pre-line">{settings.printFooter}</p>}</footer>
    </div>
  );
}
