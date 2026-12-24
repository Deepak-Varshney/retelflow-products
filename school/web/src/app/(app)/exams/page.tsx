import type { Metadata } from "next";
import { ClipboardPen, Plus } from "lucide-react";
import { apiData } from "@/api/base";
import { ExamForm } from "@/components/desk/two/exam-form";
import { loadExamChoices } from "@/components/desk/two/exam-choices";
import { loadSetup } from "@/components/desk/two/filters";
import { options, say, Status } from "@/components/desk/two/shared";
import { DataList, EmptyState, FilterSelect, PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { EXAM_STATUSES, type ExamRow } from "@/lib/types";

export const metadata: Metadata = { title: "Exams" };

const progress = (e: ExamRow) => (e.papers ? `${e.papersSubmitted} of ${e.papers} submitted` : "No papers");

export default async function ExamsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("exams");
  const { year, status } = await searchParams;
  const create = can(me, "exams", "create");
  const [exams, setup] = await Promise.all([apiData<ExamRow[]>("/exams", [], { year, status }), loadSetup()]);
  const choices = create ? await loadExamChoices(setup) : null;
  const add = choices && <ExamForm choices={choices} trigger={<Button><Plus />New exam</Button>} />;
  const sections = (e: ExamRow) => (e.sections.length > 3 ? `${e.sections.length} sections` : e.sections.map((s) => s.label).join(", "));
  return (
    <>
      <PageHeader title="Exams" description="Set the date sheet, follow marks entry, then publish results.">{add}</PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        {setup.years.length > 1 && <FilterSelect name="year" label="This year" options={setup.years.filter((y) => y.status !== "active").map((y) => ({ value: y._id, label: y.name }))} />}
        <FilterSelect name="status" label="Any status" options={options(EXAM_STATUSES)} />
      </div>
      <DataList
        rows={exams}
        href={(e) => `/exams/${e._id}`}
        empty={<EmptyState icon={ClipboardPen} title="No exams here" text="Create an exam and its papers are made for you, one for every subject." />}
        columns={[
          { key: "name", label: "Exam", render: (e) => e.name },
          { key: "kind", label: "Type", render: (e) => say(e.kind) },
          { key: "dates", label: "Dates", render: (e) => `${shortDate(e.startDate)} to ${date(e.endDate)}` },
          { key: "sections", label: "Sections", render: sections },
          { key: "progress", label: "Marks", render: progress },
          { key: "status", label: "Status", render: (e) => <Status value={e.status} /> },
        ]}
        card={(e) => (
          <>
            <div className="flex items-start justify-between gap-3"><span className="font-medium">{e.name}</span><Status value={e.status} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{shortDate(e.startDate)} to {date(e.endDate)}, {sections(e)}</p>
            <p className="text-xs text-muted-foreground">{progress(e)}</p>
          </>
        )}
      />
    </>
  );
}
