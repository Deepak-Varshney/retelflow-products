import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange } from "lucide-react";
import { apiData } from "@/api/base";
import { UrlSelect } from "@/components/desk/one/client";
import { activeStaff, getSetup, load } from "@/components/desk/one/data";
import { fromRefs, LinkButton } from "@/components/desk/one/fields";
import { TimetableEditor, type Lesson } from "@/components/desk/one/timetable-editor";
import { EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Timetable, TeachingAssignment } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Timetable" };

export default async function TimetablePage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("timetable");
  const query = await searchParams;
  const view = query.teacher || query.by === "teacher" ? "teacher" : "section";
  const [setup, staff] = await Promise.all([getSetup(), activeStaff(me, "teaching")]);
  const sections = setup.sections.filter((s) => s.status === "active");
  const section = sections.find((s) => s._id === query.section) ?? sections[0];
  const teacher = staff.find((t) => t._id === query.teacher) ?? staff[0];
  const target = view === "section" ? section?._id : teacher?._id;
  const [week, assignments] = target
    ? await Promise.all([load<Timetable>("/timetable", { [view]: target }), can(me, "academics") ? apiData<TeachingAssignment[]>("/academics/assignments", [], { [view]: target }) : ([] as TeachingAssignment[])])
    : [null, [] as TeachingAssignment[]];
  const lessons: Lesson[] = view === "section"
    ? setup.subjects.filter((s) => s.active && s.level._id === section?.level._id).sort((a, b) => a.order - b.order).map((s) => ({ key: s._id, section: { _id: section._id, label: section.label }, subject: { _id: s._id, name: s.name }, teacher: assignments.find((a) => a.subject._id === s._id)?.teacher ?? null, room: section.room }))
    : assignments.map((a) => ({ key: a._id, section: a.section, subject: a.subject, teacher: a.teacher, room: sections.find((s) => s._id === a.section._id)?.room ?? "" }));
  const editable = can(me, "timetable", "update");
  const today = new Date(`${todayIST()}T00:00:00Z`).getUTCDay() || 7;
  const count = week?.entries.length ?? 0;

  return (
    <>
      <PageHeader title="Timetable" description={week ? `${view === "section" ? section?.label : teacher?.name}, ${count} ${count === 1 ? "lesson" : "lessons"} a week` : undefined}>
        <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {([["section", "By class", "/timetable"], ["teacher", "By teacher", "/timetable?by=teacher"]] as const).map(([value, label, href]) => <Link key={value} href={href} replace aria-current={view === value ? "page" : undefined} className={cn("press flex h-10 items-center rounded-md px-3.5 text-sm text-muted-foreground lg:h-8", view === value && "bg-card font-medium text-foreground shadow-xs")}>{label}</Link>)}
        </div>
        {view === "section" && section && <UrlSelect key="section" name="section" label="Section" value={section._id} options={fromRefs(sections)} />}
        {view === "teacher" && teacher && <UrlSelect key="teacher" name="teacher" label="Teacher" value={teacher._id} clear={["by", "section"]} options={fromRefs(staff)} />}
      </PageHeader>
      {week && week.periods.some((p) => !p.isBreak) ? (
        <TimetableEditor key={`${view}:${target}`} view={view} periods={week.periods} workingDays={week.workingDays} entries={week.entries} lessons={lessons} teachers={staff.map(({ _id, name, staffNo }) => ({ _id, name, staffNo }))} editable={editable} today={today} />
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={CalendarRange} title={week ? "Set the bell times first" : view === "section" ? "There is no section yet" : "There are no teachers yet"} text={week ? "Periods come from Institution setup." : "The timetable starts once these are added."}>
            <LinkButton href={week ? "/setup/institution" : view === "section" ? "/setup/academics?tab=sections" : "/staff"} variant="outline">Open setup</LinkButton>
          </EmptyState>
        </div>
      )}
    </>
  );
}
