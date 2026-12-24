import type { Metadata } from "next";
import { api } from "@/api/base";
import { allergyText, genericNames, PrintAddenda, PrintFacts, PrintFooter, PrintText, RxTable } from "@/components/clinical/rx-print";
import { readings } from "@/components/clinical/util";
import { EmptyState, Letterhead, PrintButton } from "@/components/kit";
import { date, dateTime, label } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { PrescriptionPrint } from "@/lib/types";

export const metadata: Metadata = { title: "Prescription" };

export default async function PrescriptionPrintPage({ params }: { params: Promise<{ consultationId: string }> }) {
  const [me, { consultationId }] = await Promise.all([requireAccess("consultations"), params]);
  const result = await api<PrescriptionPrint>(`/consultations/${encodeURIComponent(consultationId)}/print`);
  if (!result.success) return <EmptyState title="This prescription cannot be printed" text={result.message} />;
  const { consultation: c, vitals, labTests, settings } = result.data;
  const generics = await genericNames(c.items);
  return (
    <div className="print-sheet">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      {settings.printHeader && <p className="mb-2 text-center text-xs whitespace-pre-line">{settings.printHeader}</p>}
      <Letterhead org={me.org} title="Prescription"><p className="text-xs">{c.rxNo}</p>{settings.registrationNo && <p className="text-xs">Reg. {settings.registrationNo}</p>}</Letterhead>
      <div className="mb-4 text-sm"><p className="font-display text-base font-bold">{c.doctor.name}</p><p>{[c.doctor.qualification, c.doctor.department].filter(Boolean).join(", ")}</p><p>Registration no. {c.doctor.regNo}, {c.doctor.regCouncil}</p></div>
      <PrintFacts facts={[["Patient", `${c.patient.name}, ${c.patient.age}, ${label(c.patient.sex)}`], ["UHID", c.patient.uhid], ["Date", date(c.date)], ["Allergies", c.patient.allergyStatus && allergyText(c.patient)]]} />
      {vitals && <PrintText title="Vitals">{readings(vitals).map((r) => `${r.label} ${r.value} ${r.unit}`).join(",  ")}</PrintText>}
      <PrintText title="Complaint">{c.complaint}</PrintText>
      <PrintText title="Findings">{c.examination}</PrintText>
      <PrintText title="Diagnosis">{c.diagnoses.length > 0 && <span className="font-bold">{c.diagnoses.join(", ")}</span>}</PrintText>
      {c.items.length > 0 && <div className="mb-5"><RxTable items={c.items} generics={generics} /></div>}
      <PrintText title="Tests">{labTests.join(", ")}</PrintText>
      <PrintText title="Advice">{c.advice}</PrintText>
      <PrintText title="Come back on">{c.followUpOn && <span className="font-bold">{date(c.followUpOn)}</span>}</PrintText>
      <PrintAddenda addenda={c.addenda} />
      <div className="mt-14 ml-auto w-64 break-inside-avoid border-t pt-2 text-right text-sm"><p className="font-semibold">{c.doctor.name}</p><p>Registration no. {c.doctor.regNo}</p><p className="text-xs">Signed in the system {dateTime(c.signedAt)}</p></div>
      <PrintFooter settings={settings} />
    </div>
  );
}
