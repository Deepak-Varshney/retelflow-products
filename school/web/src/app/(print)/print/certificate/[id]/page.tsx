import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiData } from "@/api/base";
import { loadInstitution, PaperPage, SchoolHead, Sheet, Signatures } from "@/components/desk/two/paper";
import { say } from "@/components/desk/two/shared";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Certificate } from "@/lib/types";

export const metadata: Metadata = { title: "Certificate" };

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold">{children}</strong>;

function Letter({ c, school }: { c: Certificate; school: string }) {
  const s = c.snapshot;
  const child = <>This is to certify that <B>{s.studentName}</B>{s.guardianName && <>, child of <B>{s.guardianName}</B></>}, admission number <B>{s.admissionNo}</B>,</>;
  return (
    <div className="grid gap-5 py-6 text-[1.02rem] leading-loose">
      {c.kind === "bonafide" ? (
        <>
          <p>{child} is a bonafide student of {school}, studying in <B>{s.sectionLabel}</B> during the academic year <B>{s.yearName}</B>.</p>
          <p>The date of birth in our records is <B>{date(s.dob)}</B>. The student was admitted on {date(s.admittedOn)}.</p>
          {c.purpose && <p>This certificate is issued on request for the purpose of <B>{c.purpose}</B>.</p>}
        </>
      ) : (
        <>
          <p>{child} has been a student of {school} since {date(s.admittedOn)}{s.leftOn ? <> until {date(s.leftOn)}</> : <> and is in <B>{s.sectionLabel}</B> in the academic year <B>{s.yearName}</B></>}.</p>
          <p>To the best of our knowledge, the student&apos;s conduct during this time has been <B>{s.conduct || "good"}</B>.</p>
          {c.purpose && <p>This certificate is issued on request for the purpose of <B>{c.purpose}</B>.</p>}
          <p>We wish the student every success.</p>
        </>
      )}
    </div>
  );
}

function Transfer({ c }: { c: Certificate }) {
  const s = c.snapshot;
  const rows: [string, React.ReactNode][] = [
    ["Name of the student", s.studentName],
    ["Name of the guardian", s.guardianName],
    ["Admission number", s.admissionNo],
    ["Date of birth in the admission register", date(s.dob)],
    ["Date of admission", date(s.admittedOn)],
    ["Class last attended", s.sectionLabel],
    ["Academic year", s.yearName],
    ["Date of leaving", date(s.leftOn)],
    ["Reason for leaving", s.reasonForLeaving],
    ["General conduct", s.conduct],
    ["Date of issue of this certificate", date(c.issuedOn)],
    ...(c.purpose ? [["Remarks", c.purpose] as [string, string]] : []),
  ];
  return (
    <ol className="my-4 text-sm">
      {rows.map(([label, value], i) => (
        <li key={label} className="grid grid-cols-[1.75rem_1fr] gap-x-2 border-b py-2.5 sm:grid-cols-[2rem_1fr_1fr] print:grid-cols-[2rem_1fr_1fr]">
          <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
          <span className="text-muted-foreground">{label}</span>
          <span className="col-start-2 font-medium break-words sm:col-start-auto print:col-start-auto">{value || "-"}</span>
        </li>
      ))}
    </ol>
  );
}

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("certificates"), params]);
  const [c, institution] = await Promise.all([apiData<Certificate | null>(`/certificates/${encodeURIComponent(id)}`, null), loadInstitution()]);
  if (!c) notFound();
  return (
    <PaperPage label="Print certificate">
      <Sheet>
        <SchoolHead me={me} institution={institution} title={say(c.kind)} />
        <div className="flex justify-between gap-4 text-sm"><p>No. <B>{c.number}</B></p><p>Date <B>{date(c.issuedOn)}</B></p></div>
        {c.kind === "transfer" ? <Transfer c={c} /> : <Letter c={c} school={institution?.name || me.org.name} />}
        <Signatures names={[{ label: "Prepared by", name: c.issuedBy }, { label: "Seal" }, { label: "Principal", name: institution?.principalName }]} />
      </Sheet>
    </PaperPage>
  );
}
