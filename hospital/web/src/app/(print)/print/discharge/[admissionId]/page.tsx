import type { Metadata } from "next";
import { api } from "@/api/base";
import { allergyText, genericNames, PrintAddenda, PrintFacts, PrintFooter, PrintText, RxTable } from "@/components/clinical/rx-print";
import { EmptyState, Letterhead, PrintButton } from "@/components/kit";
import { date, dateTime, label } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { DischargePrint } from "@/lib/types";

export const metadata: Metadata = { title: "Discharge summary" };

export default async function DischargePrintPage({ params }: { params: Promise<{ admissionId: string }> }) {
  const [me, { admissionId }] = await Promise.all([requireAccess("discharge"), params]);
  const result = await api<DischargePrint>(`/admissions/${encodeURIComponent(admissionId)}/discharge/print`);
  if (!result.success) return <EmptyState title="This summary cannot be printed" text={result.message} />;
  const { admission: a, patient: p, summary: s, settings } = result.data;
  const generics = await genericNames(s.items);
  return (
    <div className="print-sheet">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      {settings.printHeader && <p className="mb-2 text-center text-xs whitespace-pre-line">{settings.printHeader}</p>}
      <Letterhead org={me.org} title="Discharge summary"><p className="text-xs">{a.ipdNo}</p>{settings.registrationNo && <p className="text-xs">Reg. {settings.registrationNo}</p>}</Letterhead>
      <PrintFacts
        facts={[
          ["Patient", `${p.name}, ${p.age}, ${label(p.sex)}`],
          ["UHID", p.uhid],
          ["Admitted", dateTime(a.admittedAt)],
          ["Left", a.dischargedAt ? dateTime(a.dischargedAt) : ""],
          ["Doctor", [a.doctor.name, ...a.coDoctors.map((d) => d.name)].join(", ")],
          ["Discharge", label(s.dischargeType)],
          ["Address", [p.address, p.city, p.pincode].filter(Boolean).join(", ")],
          ["Allergies", allergyText(p)],
        ]}
      />
      <PrintText title="Final diagnosis"><span className="font-bold">{s.finalDiagnosis}</span></PrintText>
      <PrintText title="Why the patient came">{s.presentingHistory}</PrintText>
      <PrintText title="What happened in hospital">{s.hospitalCourse}</PrintText>
      <PrintText title="Procedures">{s.procedures}</PrintText>
      <PrintText title="Tests and findings">{s.investigations}</PrintText>
      <PrintText title="Condition on leaving">{s.conditionAtDischarge}</PrintText>
      {s.items.length > 0 && <div className="mb-5"><RxTable items={s.items} generics={generics} /></div>}
      <PrintText title="Advice">{s.advice}</PrintText>
      <PrintText title="Come back on">{s.followUpOn && <span className="font-bold">{date(s.followUpOn)}</span>}</PrintText>
      <PrintAddenda addenda={s.addenda} />
      {s.signedBy && <div className="mt-14 ml-auto w-64 break-inside-avoid border-t pt-2 text-right text-sm"><p className="font-semibold">{s.signedBy.name}</p><p>Registration no. {s.signedBy.regNo}</p><p className="text-xs">Signed in the system {dateTime(s.signedAt)}</p></div>}
      <PrintFooter settings={settings} />
    </div>
  );
}
