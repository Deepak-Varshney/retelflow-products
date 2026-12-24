import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { api, apiData } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Pager, Segmented } from "@/components/kit/url-controls";
import { Problem } from "@/components/mobile/problem";
import { RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { dueText, nextWorkingDays } from "@/components/mobile/say";
import { NewHomework } from "@/components/teacher/homework-form";
import type { Paged, Params } from "@/lib/base-types";
import { shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { HomeworkItem, Institution, TeacherHome } from "@/lib/types";

export const metadata: Metadata = { title: "Homework" };

export default async function TeacherHomeworkPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { due, page } = await searchParams;
  const past = due === "past";
  const [, result, home, institution] = await Promise.all([
    requireAccess("homework"),
    api<Paged<HomeworkItem>>("/homework", { query: { due: past ? "past" : "open", page } }),
    api<TeacherHome>("/home/teacher"),
    apiData<Institution | null>("/institution", null),
  ]);
  if (!home.success) return <Problem title="Homework did not load" message={home.message} />;
  if (!result.success) return <Problem title="Homework did not load" message={result.message} />;
  const today = home.data.date;
  const { items, total, page: at, limit } = result.data;

  return (
    <>
      <PageHeader title="Homework" description="Families see it as soon as you send it.">
        {home.data.teaches.length > 0 && <NewHomework teaches={home.data.teaches} today={today} days={nextWorkingDays(today, institution?.workingDays ?? [])} />}
      </PageHeader>
      <Segmented name="due" options={[{ value: "open", label: "Open" }, { value: "past", label: "Past" }]} className="mb-4" />
      {items.length ? (
        <>
          <RuledPage>
            {items.map((item) => {
              const back = item.counts.done + item.counts.checked + item.counts.incomplete;
              return (
                <RuledRow key={item._id} href={`/teacher/homework/${item._id}`} mark={shortDate(item.dueOn)}>
                  <Two top={item.title} bottom={`${item.section.label}, ${item.subject.name}. ${dueText(item.dueOn, today)}`} />
                  <span className="shrink-0 text-right text-[0.8125rem] leading-snug text-muted-foreground tabular-nums">
                    <span className="block text-sm font-medium text-foreground">{back} of {item.counts.total}</span>
                    {item.counts.done > 0 ? `${item.counts.done} to check` : "handed in"}
                  </span>
                </RuledRow>
              );
            })}
          </RuledPage>
          <Pager total={total} page={at} limit={limit} />
        </>
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon={NotebookPen}
            title={past ? "No past homework" : "No open homework"}
            text={home.data.teaches.length ? (past ? "Homework moves here after its due date." : "Tap New homework. It takes a class, one line and Send.") : "The office has not given you a subject to teach yet."}
          />
        </div>
      )}
    </>
  );
}
