import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { api, apiData } from "@/api/base";
import { Back } from "@/components/mobile/back";
import { Problem } from "@/components/mobile/problem";
import { dueText, nextWorkingDays } from "@/components/mobile/say";
import { DeleteHomework, HomeworkChecks } from "@/components/teacher/homework-checks";
import { EditHomework } from "@/components/teacher/homework-form";
import { shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { HomeworkDetail, Institution } from "@/lib/types";

export const metadata: Metadata = { title: "Check homework" };

export default async function HomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [, result, institution] = await Promise.all([requireAccess("homework", "update"), api<HomeworkDetail>(`/homework/${encodeURIComponent(id)}`), apiData<Institution | null>("/institution", null)]);
  if (!result.success)
    return (
      <>
        <Back href="/teacher/homework">Homework</Back>
        <Problem title="This homework did not load" message={result.message} />
      </>
    );
  const item = result.data;
  const today = todayIST();
  return (
    <>
      <Back href="/teacher/homework">Homework</Back>
      <header className="mb-4">
        <h1 className="text-[1.5rem] leading-tight font-bold break-words">{item.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{item.section.label}, {item.subject.name}. Set {shortDate(item.assignedOn)}. {dueText(item.dueOn, today)}.</p>
        {item.details && <p className="mt-2 max-w-2xl text-sm whitespace-pre-line break-words">{item.details}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <EditHomework item={item} today={today} days={nextWorkingDays(today, institution?.workingDays ?? [])} />
          <DeleteHomework id={item._id} />
          {/^https?:\/\//i.test(item.link) && <a href={item.link} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary lg:min-h-8"><ExternalLink className="size-4" />Open link</a>}
        </div>
      </header>
      <HomeworkChecks item={item} />
    </>
  );
}
