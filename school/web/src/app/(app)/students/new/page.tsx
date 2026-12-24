import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdmissionForm } from "@/components/desk/one/admission-form";
import { getInstitution, getSetup, load } from "@/components/desk/one/data";
import { LinkButton } from "@/components/desk/one/fields";
import { EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { EnquiryDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Admit a student" };

export default async function NewStudentPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("students", "create");
  const { enquiry: id } = await searchParams;
  const [setup, institution, enquiry] = await Promise.all([getSetup(), getInstitution(), id && can(me, "enquiries") ? load<EnquiryDetail>(`/enquiries/${id}`) : null]);
  if (enquiry?.student) redirect(`/students/${enquiry.student._id}`);
  const sections = setup.sections.filter((s) => s.status === "active");
  return (
    <>
      <PageHeader title="Admit a student" description={enquiry ? `From enquiry ${enquiry.number}. Check the details with the family.` : setup.activeYear ? `Session ${setup.activeYear.name}` : undefined}>
        <LinkButton href={enquiry ? `/enquiries/${enquiry._id}` : "/students"} variant="ghost">Cancel</LinkButton>
      </PageHeader>
      {sections.length ? (
        <AdmissionForm today={todayIST()} enquiry={enquiry} type={institution.type} levels={setup.levels} sections={sections} subjects={setup.subjects} />
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState title="There is no open section yet" text="A student needs a section to join. Open a year and add its sections first.">{can(me, "academics", "create") && <LinkButton href="/setup/academics?tab=sections">Add sections</LinkButton>}</EmptyState>
        </div>
      )}
    </>
  );
}
