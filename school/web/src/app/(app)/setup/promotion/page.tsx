import type { Metadata } from "next";
import { ArrowUpFromLine } from "lucide-react";
import { UrlSelect } from "@/components/desk/one/client";
import { getInstitution, getSetup, load } from "@/components/desk/one/data";
import { fromRefs, LinkButton } from "@/components/desk/one/fields";
import { PromotionTable } from "@/components/desk/one/promotion-table";
import { EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { PromotionPreview } from "@/lib/types";

export const metadata: Metadata = { title: "Promotion" };

export default async function PromotionPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("academics", "update");
  const { section: asked, year: askedYear } = await searchParams;
  const [setup, institution] = await Promise.all([getSetup(askedYear), getInstitution()]);
  const sections = setup.sections.filter((s) => s.status === "active" || s._id === asked);
  const id = sections.find((s) => s._id === asked)?._id ?? asked ?? sections[0]?._id;
  const year = setup.years.find((y) => y._id === askedYear) ?? setup.activeYear;
  const preview = id ? await load<PromotionPreview>("/promotion", { section: id }) : null;
  return (
    <>
      <PageHeader title="Promotion" description="Move one section at a time to its next class. Check results and attendance as you go.">
        {year && setup.years.length > 1 && <UrlSelect name="year" label="From year" value={year._id} clear={["section"]} options={fromRefs(setup.years)} />}
        {id && <UrlSelect name="section" label={preview?.from.label ?? "Section"} value={id} options={fromRefs(sections)} />}
      </PageHeader>
      {preview ? (
        <>
          {!preview.rows.length && <div className="mb-4 rounded-xl border bg-card"><EmptyState icon={ArrowUpFromLine} title={`Nobody is left in ${preview.from.label}`} text="Choose another section to go on." /></div>}
          <PromotionTable key={preview.from._id} preview={preview} today={todayIST()} minPercent={institution.minAttendancePercent} />
        </>
      ) : <div className="rounded-xl border bg-card"><EmptyState icon={ArrowUpFromLine} title="No open sections" text="Every section of this year is closed, or none is added yet."><LinkButton href="/setup/academics?tab=sections" variant="outline">Open sections</LinkButton></EmptyState></div>}
    </>
  );
}
