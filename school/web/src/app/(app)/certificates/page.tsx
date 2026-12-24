import type { Metadata } from "next";
import Link from "next/link";
import { Printer, ScrollText } from "lucide-react";
import { apiData } from "@/api/base";
import { CertificateForm } from "@/components/desk/two/certificate-form";
import { options, placeOf, say, StudentLine } from "@/components/desk/two/shared";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { CERTIFICATE_KINDS, type Certificate, type StudentDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Certificates" };

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("certificates");
  const { q, kind, page, student: studentId } = await searchParams;
  const issue = can(me, "certificates", "create") && can(me, "students");
  const [certificates, student] = await Promise.all([
    apiData<Paged<Certificate>>("/certificates", { items: [], total: 0, page: 1, limit: 25 }, { q, kind, page }),
    issue && studentId ? apiData<StudentDetail | null>(`/students/${encodeURIComponent(studentId)}`, null) : null,
  ]);
  const print = (c: Certificate) => <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/certificate/${c._id}`} />}><Printer />Print</Button>;
  return (
    <>
      <PageHeader title="Certificates" description="Bonafide, character and transfer certificates, numbered and kept.">
        {issue && <CertificateForm key={student?._id} today={todayIST()} canOverride={can(me, "certificates", "delete")} student={student ? { value: student._id, label: student.name, hint: placeOf(student) } : undefined} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Student or number" />
        <FilterSelect name="kind" label="All certificates" options={options(CERTIFICATE_KINDS)} />
      </div>
      <DataList
        rows={certificates.items}
        empty={<EmptyState icon={ScrollText} title="No certificates found" text="Certificates you issue are listed here, ready to print again." />}
        columns={[
          { key: "number", label: "Number", render: (c) => <Link href={`/print/certificate/${c._id}`} className="font-medium hover:underline">{c.number}</Link> },
          { key: "kind", label: "Certificate", render: (c) => say(c.kind) },
          { key: "student", label: "Student", render: (c) => <StudentLine student={c.student} /> },
          { key: "purpose", label: "Purpose", className: "whitespace-normal", render: (c) => c.purpose || "-" },
          { key: "issued", label: "Issued", render: (c) => <>{date(c.issuedOn)}<span className="block text-xs text-muted-foreground">{c.issuedBy}</span></> },
          { key: "do", label: "", align: "right", render: print },
        ]}
        card={(c) => (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="truncate font-medium">{c.student.name}</p><p className="text-xs text-muted-foreground">{say(c.kind)}, {date(c.issuedOn)}</p><p className="text-xs text-muted-foreground">{c.number}</p></div>
            {print(c)}
          </div>
        )}
      />
      <Pager {...certificates} />
    </>
  );
}
