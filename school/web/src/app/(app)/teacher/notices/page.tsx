import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Pager } from "@/components/kit/url-controls";
import { NoticeList } from "@/components/mobile/notices";
import { Problem } from "@/components/mobile/problem";
import { NewNotice } from "@/components/teacher/notice-form";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { Notice, SectionRef, TeacherHome } from "@/lib/types";

export const metadata: Metadata = { title: "Notices" };

export default async function TeacherNoticesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { open, page } = await searchParams;
  const [me, result, home] = await Promise.all([requireAccess("notices"), api<Paged<Notice>>("/notices", { query: { page } }), api<TeacherHome>("/home/teacher")]);
  if (!result.success) return <Problem title="Notices did not load" message={result.message} />;
  const { items, total, page: at, limit } = result.data;
  const sections: SectionRef[] = home.success ? [...new Map([...home.data.classTeacherOf, ...home.data.teaches.map((t) => t.section)].map((s) => [s._id, s])).values()] : [];
  return (
    <>
      <PageHeader title="Notices">{can(me, "notices", "create") && sections.length > 0 && <NewNotice sections={sections} />}</PageHeader>
      {items.length ? (
        <>
          <NoticeList notices={items} open={open} />
          <Pager total={total} page={at} limit={limit} />
        </>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={Megaphone} title="No notices yet" text="Notices from the school, and the ones you send to your classes, show here." /></div>
      )}
    </>
  );
}
