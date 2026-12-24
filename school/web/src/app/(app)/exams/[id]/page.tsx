import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, GraduationCap, Printer } from "lucide-react";
import { addMissingPapers, deleteExam, reopenPaper, setExamStatus } from "@/actions/desk-exams";
import { apiData } from "@/api/base";
import { DeleteButton } from "@/components/desk/two/delete-button";
import { loadExamChoices } from "@/components/desk/two/exam-choices";
import { ExamForm } from "@/components/desk/two/exam-form";
import { loadSetup } from "@/components/desk/two/filters";
import { PaperForm } from "@/components/desk/two/paper-form";
import { say, Status, StudentLine } from "@/components/desk/two/shared";
import { ActionButton, ConfirmButton, DataList, EmptyState, FilterSelect, PageHeader, Pager, Panel, Segmented } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Me, Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, shortDate, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { ExamDetail, ExamPaper, ReportCardRow } from "@/lib/types";

export const metadata: Metadata = { title: "Exam" };

function Papers({ me, exam, section }: { me: Me; exam: ExamDetail; section?: string }) {
  const edit = can(me, "exams", "update") && exam.status !== "published";
  const rows = exam.items.filter((p) => !section || p.section._id === section).sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9") || a.startTime.localeCompare(b.startTime) || a.section.label.localeCompare(b.section.label));
  const when = (p: ExamPaper) => (p.date ? weekdayDate(p.date) : "No date yet");
  const hours = (p: ExamPaper) => (p.startTime ? `${p.startTime}${p.endTime && ` to ${p.endTime}`}` : "");
  const max = (p: ExamPaper) => (p.maxInternal ? `${p.maxTheory} + ${p.maxInternal}` : String(p.maxTheory));
  const marks = (p: ExamPaper) =>
    p.status === "submitted" ? <Status value="submitted" tone="success" /> : (
      <span className="block w-32">
        <span className="text-xs text-muted-foreground tabular-nums">{p.entered} of {p.total} entered</span>
        <span className="mt-1 block h-1.5 rounded-r-[4px] bg-muted"><span className="block h-full rounded-r-[4px] bg-chart-1" style={{ width: `${p.total ? (p.entered / p.total) * 100 : 0}%` }} /></span>
      </span>
    );
  const actions = (p: ExamPaper) =>
    edit && (
      <span className="inline-flex gap-1">
        {p.status === "submitted" && <ConfirmButton variant="ghost" size="sm" label="Reopen" title={`Reopen ${p.subject.name}, ${p.section.label}?`} text="The teacher will be able to change the marks and must submit them again." action={reopenPaper.bind(null, exam._id, p._id)} successMessage="Paper reopened" />}
        <PaperForm exam={exam} paper={p} />
      </span>
    );
  return (
    <DataList
      rows={rows}
      empty={<EmptyState icon={FileText} title="No papers here" text="Sections graded by skill levels have no papers. If a subject was added later, use Add missing papers." />}
      columns={[
        { key: "date", label: "Date", render: (p) => <><span className={p.date ? "font-medium" : "text-muted-foreground"}>{when(p)}</span><span className="block text-xs text-muted-foreground tabular-nums">{hours(p)}</span></> },
        { key: "subject", label: "Subject", render: (p) => p.subject.name },
        { key: "section", label: "Section", render: (p) => p.section.label },
        { key: "room", label: "Room", render: (p) => p.room || "-" },
        { key: "teacher", label: "Marks by", render: (p) => p.teacher?.name ?? <span className="text-warning">No teacher</span> },
        { key: "max", label: "Out of", align: "right", render: max },
        { key: "marks", label: "Marks", render: marks },
        { key: "do", label: "", align: "right", render: actions },
      ]}
      card={(p) => (
        <>
          <div className="flex items-start justify-between gap-3"><span><span className="block font-medium">{p.subject.name}</span><span className="text-xs text-muted-foreground">{p.section.label}, {p.teacher?.name ?? "no teacher"}</span></span><span className="text-right text-sm">{when(p)}<span className="block text-xs text-muted-foreground tabular-nums">{hours(p)}</span></span></div>
          <div className="mt-2 flex items-center justify-between gap-3">{marks(p)}{actions(p)}</div>
        </>
      )}
    />
  );
}

async function Results({ exam, section, page }: { exam: ExamDetail; section?: string; page?: string }) {
  if (exam.status !== "published") return <Panel><EmptyState icon={GraduationCap} title="Results are not published yet" text="They appear here as soon as you publish the exam." /></Panel>;
  const cards = await apiData<Paged<ReportCardRow>>("/report-cards", { items: [], total: 0, page: 1, limit: 25 }, { exam: exam._id, section, page });
  const score = (c: ReportCardRow) => (c.sgpa !== null ? `SGPA ${c.sgpa.toFixed(2)}` : c.percent !== null ? `${c.percent.toFixed(1)}%` : "-");
  return (
    <>
      <DataList
        rows={cards.items}
        empty={<EmptyState icon={GraduationCap} title="No results in this section" />}
        columns={[
          { key: "student", label: "Student", render: (c) => <StudentLine student={c.student} /> },
          { key: "score", label: "Result", align: "right", render: (c) => <span className="font-medium">{score(c)}</span> },
          { key: "grade", label: "Grade", render: (c) => c.grade || "-" },
          { key: "result", label: "", render: (c) => c.result !== "not_applicable" && <Status value={c.result} /> },
          { key: "do", label: "", align: "right", render: (c) => <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/report-card/${c._id}`} />}><Printer />Open</Button> },
        ]}
        card={(c) => <Link href={`/print/report-card/${c._id}`} className="flex items-center justify-between gap-3"><StudentLine student={c.student} /><span className="shrink-0 text-right text-sm"><span className="block font-medium tabular-nums">{score(c)}</span><span className="text-xs text-muted-foreground">{c.grade && `Grade ${c.grade}`}</span></span></Link>}
      />
      <Pager {...cards} />
    </>
  );
}

export default async function ExamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const [me, { id }, { tab, section, page }] = await Promise.all([requireAccess("exams"), params, searchParams]);
  const exam = await apiData<ExamDetail | null>(`/exams/${encodeURIComponent(id)}`, null);
  if (!exam) notFound();
  const update = can(me, "exams", "update");
  const choices = update && exam.status !== "published" ? await loadExamChoices(await loadSetup()) : null;
  const waiting = exam.papers - exam.papersSubmitted;
  const undated = exam.items.filter((p) => !p.date).length;
  const move = setExamStatus.bind(null, exam._id);

  const notes = [
    exam.status === "draft" && undated > 0 && `${undated} ${undated === 1 ? "paper has" : "papers have"} no date yet.`,
    exam.status === "draft" && "Teachers cannot enter marks until you open marks entry.",
    exam.status === "marks_open" && (waiting ? `${waiting} of ${exam.papers} papers are still with teachers. Publish once all are submitted.` : "Every paper is submitted. The results are ready to publish."),
    exam.status === "published" && `Published ${dateTime(exam.publishedAt)}. Families can see these results.`,
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{exam.name}<Status value={exam.status} /></span>} description={`${say(exam.kind)}, ${shortDate(exam.startDate)} to ${date(exam.endDate)}, ${exam.year.name}`}>
        {exam.status === "draft" && can(me, "exams", "delete") && <DeleteButton title={`Delete ${exam.name}?`} text="Its papers are deleted too." action={deleteExam.bind(null, exam._id)} to="/exams" />}
        {choices && <ExamForm exam={exam} choices={choices} trigger={<Button variant="outline">Edit</Button>} />}
        {update && exam.status === "draft" && <ConfirmButton variant="default" label="Open marks entry" title="Open marks entry?" text="Teachers can start entering marks, and families can see the date sheet. Sections and weights cannot be changed after this." action={move.bind(null, "marks_open")} successMessage="Marks entry is open" />}
        {update && exam.status === "marks_open" && <ConfirmButton variant="default" label="Publish results" title={`Publish ${exam.name}?`} text={waiting ? `${waiting} papers are not submitted yet, so this will not go through.` : "Report cards are worked out and every family is told."} action={move.bind(null, "published")} successMessage="Results published" />}
        {update && exam.status === "published" && <ConfirmButton label="Take results back" title="Take the results back?" text="Families stop seeing them at once, and teachers can correct marks you reopen." action={move.bind(null, "marks_open")} successMessage="Results are hidden from families" />}
      </PageHeader>

      <div className="mb-4 rounded-xl border bg-card px-4 py-3 text-sm lg:px-5">
        <p>{notes.join(" ")}</p>
        <p className="mt-1 text-muted-foreground">
          {exam.scale.name}, pass at {exam.scale.passPercent}%{exam.passSeparately && " in theory and internal separately"}.
          {exam.components.length > 0 && ` This exam counts ${exam.ownWeight}%, ${exam.components.map((c) => `${c.exam.name} ${c.weight}%`).join(", ")}.`}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented name="tab" options={[{ value: "papers", label: "Date sheet and marks" }, { value: "results", label: "Results" }]} />
        <FilterSelect name="section" label="All sections" options={exam.sections.map((s) => ({ value: s._id, label: s.label }))} />
        {tab === "results" && exam.status === "published" && section && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/print/report-cards?exam=${exam._id}&section=${section}`} />}><Printer />Print whole section</Button>}
        {tab !== "results" && update && exam.status !== "published" && <ActionButton variant="ghost" size="lg" action={addMissingPapers.bind(null, exam._id)} successMessage="Papers are up to date">Add missing papers</ActionButton>}
      </div>
      {tab === "results" ? <Results exam={exam} section={section} page={page} /> : <Papers me={me} exam={exam} section={section} />}
      {tab === "results" && exam.status === "published" && !section && <p className="mt-3 text-sm text-muted-foreground">Choose a section to print all its report cards together.</p>}
    </>
  );
}
