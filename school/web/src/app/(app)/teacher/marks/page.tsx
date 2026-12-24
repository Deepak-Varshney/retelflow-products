import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, PenLine } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Problem } from "@/components/mobile/problem";
import { Block, InkTick, Line, Two } from "@/components/mobile/ruled";
import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { ExamPaper } from "@/lib/types";

export const metadata: Metadata = { title: "Marks" };

export default async function TeacherMarksPage() {
  const [, result] = await Promise.all([requireAccess("marks"), api<ExamPaper[]>("/marks/papers")]);
  if (!result.success) return <Problem title="Your papers did not load" message={result.message} />;
  const exams = [...new Map(result.data.map((p) => [p.exam._id, p.exam])).values()].map((exam) => {
    const papers = result.data.filter((p) => p.exam._id === exam._id);
    return { exam, papers, open: papers.some((p) => p.examStatus === "marks_open" && p.status === "open") };
  });
  exams.sort((a, b) => Number(b.open) - Number(a.open));

  return (
    <>
      <PageHeader title="Marks" description="Marks save as you type. Submit a paper when every student is entered.">
        <Button variant="outline" nativeButton={false} render={<Link href="/teacher/remarks" />}>Class remarks</Button>
      </PageHeader>
      {exams.length ? (
        <div className="grid max-w-4xl gap-6">
          {exams.map(({ exam, papers }) => (
            <Block key={exam._id} title={exam.name}>
              {papers.map((paper) => {
                const done = paper.status === "submitted";
                return (
                  <Line key={paper._id} href={`/teacher/marks/${paper._id}`}>
                    <span className="min-w-0 flex-1">
                      <Two top={`${paper.section.label}, ${paper.subject.name}`} bottom={done ? "Submitted" : paper.examStatus === "draft" ? "Marks entry has not opened" : `${paper.entered} of ${paper.total} entered${paper.date ? `. Exam on ${shortDate(paper.date)}` : ""}`} />
                      {!done && paper.examStatus !== "draft" && (
                        <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${paper.total ? (paper.entered / paper.total) * 100 : 0}%` }} />
                        </span>
                      )}
                    </span>
                    {done ? <InkTick className="h-6 w-7 shrink-0" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
                  </Line>
                );
              })}
            </Block>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={PenLine} title="No papers to mark" text="Your papers show here when the school opens an exam for marks." /></div>
      )}
    </>
  );
}
