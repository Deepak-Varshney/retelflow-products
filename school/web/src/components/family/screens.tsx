import { Award, BookOpen, CalendarCheck, Megaphone, NotebookPen, Table2 } from "lucide-react";
import { api, apiData } from "@/api/base";
import { EmptyState } from "@/components/kit/layout";
import { Pager, Segmented } from "@/components/kit/url-controls";
import { AttendanceView } from "@/components/mobile/attendance-view";
import { NoticeList } from "@/components/mobile/notices";
import { Problem } from "@/components/mobile/problem";
import { DateSheet, ReportView, resultText } from "@/components/mobile/report";
import { Block, Line, Two } from "@/components/mobile/ruled";
import { dueText, nowMinutes, plural, weekdayOf } from "@/components/mobile/say";
import { TimetableView } from "@/components/mobile/timetable-view";
import type { Paged } from "@/lib/base-types";
import { money, shortDate, todayIST } from "@/lib/format";
import type { BookIssue, CalendarEvent, ExamPaper, HomeworkItem, Notice, ReportCard, ReportCardRow, StudentAttendance, StudentRef, Timetable } from "@/lib/types";
import { HomeworkList } from "./homework-list";

const Sheet = ({ children }: { children: React.ReactNode }) => <div className="rounded-xl border bg-card">{children}</div>;

export async function TimetableScreen({ student }: { student: StudentRef }) {
  const result = await api<Timetable>("/timetable", { query: { student: student._id } });
  if (!result.success) return <Problem title="The timetable did not load" message={result.message} />;
  if (!result.data.entries.length) return <Sheet><EmptyState icon={Table2} title="No timetable yet" text="Lessons show here when the school sets them." /></Sheet>;
  return <TimetableView timetable={result.data} today={weekdayOf(todayIST())} now={nowMinutes()} by="subject" />;
}

export async function HomeworkScreen({ student, due, page }: { student: StudentRef; due?: string; page?: string }) {
  const past = due === "past";
  const result = await api<Paged<HomeworkItem>>("/homework", { query: { student: student._id, due: past ? "past" : "open", page } });
  return (
    <>
      <Segmented name="due" options={[{ value: "open", label: "To do" }, { value: "past", label: "Past" }]} className="mb-4" />
      {!result.success ? (
        <Problem title="Homework did not load" message={result.message} />
      ) : result.data.items.length ? (
        <>
          <HomeworkList items={result.data.items} student={student._id} today={todayIST()} ruled />
          <Pager total={result.data.total} page={result.data.page} limit={result.data.limit} />
        </>
      ) : (
        <Sheet><EmptyState icon={NotebookPen} title={past ? "No past homework" : "Nothing is due"} text={past ? undefined : "New homework shows here as soon as a teacher sets it."} /></Sheet>
      )}
    </>
  );
}

export async function AttendanceScreen({ student }: { student: StudentRef }) {
  const result = await api<StudentAttendance>(`/attendance/student/${student._id}`);
  if (!result.success) return <Problem title="Attendance did not load" message={result.message} />;
  const events = await apiData<CalendarEvent[]>("/calendar", [], { from: result.data.from, to: result.data.to });
  if (!result.data.days.length) return <Sheet><EmptyState icon={CalendarCheck} title="No attendance yet" text="It shows here after the first day is marked." /></Sheet>;
  return <AttendanceView data={result.data} holidays={events.filter((e) => e.kind === "holiday")} />;
}

export async function ResultsScreen({ student, path, card: wanted }: { student: StudentRef; path: string; card?: string }) {
  const [rows, papers] = await Promise.all([api<Paged<ReportCardRow>>("/report-cards", { query: { student: student._id, limit: 40 } }), api<ExamPaper[]>("/papers/upcoming", { query: { student: student._id } })]);
  if (!rows.success) return <Problem title="Results did not load" message={rows.message} />;
  const list = [...rows.data.items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const chosen = list.find((r) => r._id === wanted) ?? list[0];
  const card = chosen ? await api<ReportCard>(`/report-cards/${chosen._id}`) : null;
  const others = list.filter((r) => r !== chosen);
  return (
    <div className="grid gap-6">
      {papers.success && papers.data.length > 0 && <DateSheet papers={papers.data} today={todayIST()} />}
      {!card ? (
        <Sheet><EmptyState icon={Award} title="No results yet" text="A result shows here on the day the school publishes it." /></Sheet>
      ) : card.success ? (
        <ReportView card={card.data} />
      ) : (
        <Problem title="This result did not load" message={card.message} />
      )}
      {others.length > 0 && (
        <Block title="Other results">
          {others.map((r) => (
            <Line key={r._id} href={`${path}?student=${student._id}&card=${r._id}`}>
              <Two top={r.exam.name} bottom={shortDate(r.publishedAt)} />
              <span className="shrink-0 text-sm font-medium tabular-nums">{resultText(r)}</span>
            </Line>
          ))}
        </Block>
      )}
    </div>
  );
}

export async function NoticesScreen({ open, page }: { open?: string; page?: string }) {
  const result = await api<Paged<Notice>>("/notices", { query: { page } });
  if (!result.success) return <Problem title="Notices did not load" message={result.message} />;
  if (!result.data.items.length) return <Sheet><EmptyState icon={Megaphone} title="No notices yet" /></Sheet>;
  return (
    <>
      <NoticeList notices={result.data.items} open={open} />
      <Pager total={result.data.total} page={result.data.page} limit={result.data.limit} />
    </>
  );
}

/** Books with the student now, then the ones already returned. */
export async function BooksList({ student }: { student: StudentRef }) {
  const result = await api<Paged<BookIssue>>("/library/issues", { query: { borrower: student._id, limit: 40 } });
  if (!result.success) return <Problem title="Library books did not load" message={result.message} />;
  const today = todayIST();
  const out = result.data.items.filter((i) => i.status === "issued");
  const before = result.data.items.filter((i) => i.status !== "issued");
  const fine = (i: BookIssue) => (i.finePaise > 0 ? `${money(i.finePaise)} fine${i.finePaid ? " paid" : ""}` : "");
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Block title="With you now">
        {out.length ? (
          out.map((i) => (
            <Line key={i._id}>
              <Two top={i.book.title} bottom={i.book.author} />
              <span className={`shrink-0 text-right text-sm ${i.daysLate > 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}>{i.daysLate > 0 ? `${plural(i.daysLate, "day")} late` : dueText(i.dueOn, today)}{fine(i) && <span className="block text-[0.8125rem]">{fine(i)}</span>}</span>
            </Line>
          ))
        ) : (
          <EmptyState icon={BookOpen} title="No books out" text="Books from the school library show here with their return date." />
        )}
      </Block>
      {before.length > 0 && (
        <Block title="Earlier">
          {before.map((i) => (
            <Line key={i._id}>
              <Two top={i.book.title} bottom={i.book.author} strong={false} />
              <span className="shrink-0 text-right text-[0.8125rem] text-muted-foreground">{i.status === "lost" ? "Lost" : `Returned ${shortDate(i.returnedOn)}`}{fine(i) && <span className="block">{fine(i)}</span>}</span>
            </Line>
          ))}
        </Block>
      )}
    </div>
  );
}
