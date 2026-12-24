import type { Metadata } from "next";
import Link from "next/link";
import { Phone, Users } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Pager, SearchInput } from "@/components/kit/url-controls";
import { LinkChips } from "@/components/mobile/chips";
import { Problem } from "@/components/mobile/problem";
import { RuledPage, Two } from "@/components/mobile/ruled";
import type { Paged, Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { SectionRef, StudentRow, TeacherHome } from "@/lib/types";

export const metadata: Metadata = { title: "My students" };

export default async function TeacherClassPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { section: wanted, search, page } = await searchParams;
  const [, home] = await Promise.all([requireAccess("students"), api<TeacherHome>("/home/teacher")]);
  if (!home.success) return <Problem title="Your classes did not load" message={home.message} />;
  // The teacher's own class first, then the ones they teach.
  const sections: SectionRef[] = [...new Map([...home.data.classTeacherOf, ...home.data.teaches.map((t) => t.section)].map((s) => [s._id, s])).values()];
  const section = sections.find((s) => s._id === wanted) ?? sections[0];
  if (!section)
    return (
      <>
        <PageHeader title="Students" />
        <div className="rounded-xl border bg-card"><EmptyState icon={Users} title="No classes yet" text="Your classes show here when the office gives you a class or a subject." /></div>
      </>
    );
  const result = await api<Paged<StudentRow>>("/students", { query: { section: section._id, q: search, page, limit: 60 } });

  return (
    <>
      <PageHeader title="Students"><SearchInput placeholder="Name or admission number" /></PageHeader>
      {sections.length > 1 && <LinkChips label="Class" value={section._id} options={sections.map((s) => ({ value: s._id, label: s.label, href: `/teacher/class?section=${s._id}` }))} />}
      {!result.success ? (
        <Problem title="Students did not load" message={result.message} />
      ) : result.data.items.length ? (
        <>
          <RuledPage className="md:columns-2 md:gap-0 xl:columns-3">
            {[...result.data.items].sort((a, b) => (a.rollNo ?? 9999) - (b.rollNo ?? 9999)).map((s) => (
              <div key={s._id} className="flex min-h-14 break-inside-avoid border-b border-rule">
                <Link href={`/teacher/class/${s._id}`} className="flex min-w-0 flex-1 transition-colors duration-150 active:bg-muted lg:hover:bg-muted/50">
                  <span className="flex w-12 shrink-0 items-center justify-end border-r border-margin pr-2 text-sm text-muted-foreground tabular-nums sm:w-14">{s.rollNo ?? "-"}</span>
                  <span className="flex min-w-0 flex-1 items-center py-2 pl-3"><Two top={s.name} bottom={s.primaryGuardian?.name} /></span>
                </Link>
                {s.primaryGuardian?.phone && <a href={`tel:+91${s.primaryGuardian.phone}`} aria-label={`Call ${s.primaryGuardian.name}`} className="press grid w-14 shrink-0 place-items-center text-primary active:bg-muted"><Phone className="size-[1.15rem]" /></a>}
              </div>
            ))}
          </RuledPage>
          <Pager total={result.data.total} page={result.data.page} limit={result.data.limit} />
        </>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={Users} title={search ? "Nobody matches this search" : "No students in this class yet"} /></div>
      )}
    </>
  );
}
