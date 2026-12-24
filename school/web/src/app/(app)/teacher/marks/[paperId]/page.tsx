import type { Metadata } from "next";
import { api } from "@/api/base";
import { Back } from "@/components/mobile/back";
import { Problem } from "@/components/mobile/problem";
import { MarksSheet } from "@/components/teacher/marks-sheet";
import { requireAccess } from "@/lib/session";
import type { MarkSheet } from "@/lib/types";

export const metadata: Metadata = { title: "Enter marks" };

export default async function MarksPage({ params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  const [, result] = await Promise.all([requireAccess("marks"), api<MarkSheet>(`/marks/papers/${encodeURIComponent(paperId)}`)]);
  if (!result.success)
    return (
      <>
        <Back href="/teacher/marks">Marks</Back>
        <Problem title="This paper did not load" message={result.message} />
      </>
    );
  const { paper } = result.data;
  return (
    <>
      <Back href="/teacher/marks">Marks</Back>
      <header className="mb-3">
        <h1 className="text-[1.5rem] leading-tight font-bold break-words">{paper.section.label}, {paper.subject.name}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{paper.exam.name}. {paper.maxInternal ? `Theory out of ${paper.maxTheory}, internal out of ${paper.maxInternal}.` : `Out of ${paper.maxTheory}.`}</p>
      </header>
      <MarksSheet sheet={result.data} />
    </>
  );
}
