import type { Metadata } from "next";
import { Award } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Back } from "@/components/mobile/back";
import { LinkChips } from "@/components/mobile/chips";
import { Problem } from "@/components/mobile/problem";
import { RemarksEntry } from "@/components/teacher/remarks-entry";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { ExamRow, RemarkSheet, TeacherHome } from "@/lib/types";

export const metadata: Metadata = { title: "Class remarks" };

export default async function RemarksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const wanted = await searchParams;
  const [, home, exams] = await Promise.all([requireAccess("marks"), api<TeacherHome>("/home/teacher"), api<ExamRow[]>("/exams")]);
  if (!home.success) return <Problem title="Remarks did not load" message={home.message} />;
  if (!exams.success) return <Problem title="Remarks did not load" message={exams.message} />;

  const sections = home.data.classTeacherOf;
  const section = sections.find((s) => s._id === wanted.section) ?? sections[0];
  const choices = exams.data
    .filter((e) => e.status !== "draft" && section && e.sections.some((s) => s._id === section._id))
    .sort((a, b) => Number(b.status === "marks_open") - Number(a.status === "marks_open") || b.startDate.localeCompare(a.startDate));
  const exam = choices.find((e) => e._id === wanted.exam) ?? choices[0];
  const sheet = section && exam ? await api<RemarkSheet>("/marks/remarks", { query: { exam: exam._id, section: section._id } }) : null;
  const href = (s: string, e?: string) => `/teacher/remarks?section=${s}${e ? `&exam=${e}` : ""}`;

  return (
    <>
      <Back href="/teacher/marks">Marks</Back>
      <PageHeader title="Class remarks" description="Skills and a line for each child's report card." />
      {!section ? (
        <div className="rounded-xl border bg-card"><EmptyState icon={Award} title="You are not a class teacher this year" text="Only the class teacher writes remarks for report cards." /></div>
      ) : (
        <>
          {sections.length > 1 && <LinkChips label="Class" value={section._id} options={sections.map((s) => ({ value: s._id, label: s.label, href: href(s._id) }))} />}
          {choices.length > 1 && <LinkChips label="Exam" value={exam._id} options={choices.map((e) => ({ value: e._id, label: e.name, href: href(section._id, e._id) }))} />}
          {!exam || !sheet ? (
            <div className="rounded-xl border bg-card"><EmptyState icon={Award} title="No exam is open for remarks" text="Remarks start when the school opens an exam for marks." /></div>
          ) : !sheet.success ? (
            <Problem title="Remarks did not load" message={sheet.message} />
          ) : sheet.data.rows.length ? (
            <RemarksEntry sheet={sheet.data} />
          ) : (
            <div className="rounded-xl border bg-card"><EmptyState icon={Award} title="No students in this class yet" /></div>
          )}
        </>
      )}
    </>
  );
}
