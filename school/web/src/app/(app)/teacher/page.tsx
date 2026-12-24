import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardPen, Coffee } from "lucide-react";
import { api } from "@/api/base";
import { EmptyState } from "@/components/kit/layout";
import { LiveRefresh } from "@/components/kit/live-refresh";
import { Problem } from "@/components/mobile/problem";
import { Block, BlockLink, InkTick, Line, Marker, RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { clock, dayName, dueText, longDay, nowMinutes, plural, toMinutes } from "@/components/mobile/say";
import { LeaveRequest } from "@/components/teacher/leave-request";
import { Button } from "@/components/ui/button";
import { requireAccess } from "@/lib/session";
import type { TeacherHome } from "@/lib/types";
import { roomLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Today" };

type Task = TeacherHome["attendanceTasks"][number];
const sheetHref = (task: Task, day: string) => `/teacher/attendance/sheet?section=${task.section._id}&date=${day}&period=${task.period}`;

function AttendanceCard({ task, day }: { task: Task; day: string }) {
  const name = task.subject ? `${task.section.label}, ${task.subject.name}` : task.section.label;
  if (task.saved || task.locked)
    return (
      <Link href={sheetHref(task, day)} className="press flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-2.5">
        {task.saved && <InkTick className="h-7 w-8 shrink-0" />}
        <Two top={name} bottom={task.counts ? `${task.counts.present + task.counts.late} here, ${task.counts.absent} absent${task.counts.leave ? `, ${task.counts.leave} on leave` : ""}` : "Not marked in time. The sheet is locked."} />
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    );
  return (
    <Link href={sheetHref(task, day)} className="press block rounded-2xl bg-primary p-4 text-primary-foreground shadow-[0_14px_28px_-18px_var(--primary)] sm:flex sm:items-center sm:gap-6 sm:p-5">
      <span className="block min-w-0 flex-1">
        <span className="block font-display text-[1.6rem] leading-tight font-bold break-words">{name}</span>
        <span className="mt-0.5 block text-sm opacity-85">Attendance is not marked yet</span>
      </span>
      <span className="mt-4 flex h-13 items-center justify-center gap-2 rounded-xl bg-primary-foreground px-6 text-base font-semibold text-primary sm:mt-0">
        <ClipboardPen className="size-5" />
        Take attendance
      </span>
    </Link>
  );
}

export default async function TeacherHomePage() {
  const [, result] = await Promise.all([requireAccess("attendance"), api<TeacherHome>("/home/teacher")]);
  if (!result.success) return <Problem title="Your day did not load" message={result.message} />;
  const home = result.data;
  const now = nowMinutes();
  const left = home.lessons.filter((l) => toMinutes(l.end) > now);
  const covers = home.lessons.filter((l) => l.coveringFor);
  const tasks = [...home.attendanceTasks].sort((a, b) => Number(a.saved || a.locked) - Number(b.saved || b.locked) || a.period - b.period);
  // One clear job at a time: in period mode only the first open lesson gets the large card.
  const open = tasks.filter((t) => !t.saved && !t.locked);
  const rest = tasks.filter((t) => t.saved || t.locked);

  return (
    <>
      <LiveRefresh seconds={60} />
      <header className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.75rem] leading-none font-bold">{dayName(home.date)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{longDay(home.date)}</p>
        </div>
        {!home.closedReason && home.lessons.length > 0 && <p className="text-right text-sm text-muted-foreground">{left.length ? `${plural(left.length, "lesson")} left` : "Lessons are over"}</p>}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-5">
          {!home.closedReason && tasks.length > 0 && (
            <div className="grid gap-2.5">
              {open.slice(0, 1).map((task) => <AttendanceCard key={`${task.section._id}:${task.period}`} task={task} day={home.date} />)}
              {open.slice(1).map((task) => (
                <Link key={`${task.section._id}:${task.period}`} href={sheetHref(task, home.date)} className="press flex min-h-14 items-center gap-3 rounded-xl border border-primary/40 bg-card px-4 py-2">
                  <Two top={task.subject ? `${task.section.label}, ${task.subject.name}` : task.section.label} bottom={task.period ? `Period ${task.period}` : undefined} />
                  <span className="text-sm font-semibold text-primary">Take</span>
                </Link>
              ))}
              {rest.map((task) => <AttendanceCard key={`${task.section._id}:${task.period}`} task={task} day={home.date} />)}
            </div>
          )}

          {covers.length > 0 && (
            <p className="rounded-lg bg-marker/25 px-3.5 py-2.5 text-sm">
              You cover {covers.map((c) => `${c.section.label} in period ${c.period}`).join(" and ")} today.
            </p>
          )}

          {home.closedReason ? (
            <div className="rounded-xl border bg-card"><EmptyState icon={Coffee} title={home.closedReason} text="No lessons today." /></div>
          ) : home.lessons.length === 0 ? (
            <div className="rounded-xl border bg-card"><EmptyState icon={Coffee} title="No lessons today" text="Your timetable has nothing for this day." /></div>
          ) : (
            <RuledPage>
              {home.lessons.map((lesson) => {
                const current = now >= toMinutes(lesson.start) && now < toMinutes(lesson.end);
                const over = now >= toMinutes(lesson.end);
                return (
                  <RuledRow key={lesson.period} now={current} mark={clock(lesson.start, true)} className={over ? "opacity-60" : undefined}>
                    <Two
                      top={current ? <Marker>{lesson.section.label}</Marker> : lesson.section.label}
                      bottom={[lesson.subject.name, lesson.room && roomLabel(lesson.room)].filter(Boolean).join(", ")}
                    />
                    {lesson.coveringFor ? (
                      <span className="max-w-[45%] shrink-0 text-right text-[0.8125rem] leading-snug text-warning">Covering for {lesson.coveringFor.name}</span>
                    ) : (
                      current && <span className="shrink-0 text-[0.8125rem] text-muted-foreground">until {clock(lesson.end, true)}</span>
                    )}
                  </RuledRow>
                );
              })}
            </RuledPage>
          )}
        </div>

        <div className="grid gap-5">
          {home.studentLeaves.length > 0 && (
            <Block title="Leave requests" action={<BlockLink href="/teacher/leaves">See all</BlockLink>}>
              {home.studentLeaves.slice(0, 3).map((leave) => <LeaveRequest key={leave._id} leave={leave} />)}
            </Block>
          )}

          {home.marksDue.length > 0 && (
            <Block title="Marks to enter" action={<BlockLink href="/teacher/marks">See all</BlockLink>}>
              {home.marksDue.slice(0, 4).map((paper) => (
                <Line key={paper._id} href={`/teacher/marks/${paper._id}`}>
                  <Two top={`${paper.section.label}, ${paper.subject.name}`} bottom={paper.exam.name} />
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{paper.entered} of {paper.total}</span>
                </Line>
              ))}
            </Block>
          )}

          <Block title="Homework to check" action={<BlockLink href="/teacher/homework">Homework</BlockLink>}>
            {home.homeworkToCheck.length ? (
              home.homeworkToCheck.slice(0, 4).map((item) => (
                <Line key={item._id} href={`/teacher/homework/${item._id}`}>
                  <Two top={item.title} bottom={`${item.section.label}. ${dueText(item.dueOn, home.date)}`} />
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{item.done} of {item.total} done</span>
                </Line>
              ))
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <p className="text-sm text-muted-foreground">Nothing is waiting to be checked.</p>
                <Button variant="outline" nativeButton={false} render={<Link href="/teacher/homework" />}>Set homework</Button>
              </div>
            )}
          </Block>

          {home.notices.length > 0 && (
            <Block title="Notices" action={<BlockLink href="/teacher/notices">See all</BlockLink>}>
              {home.notices.slice(0, 3).map((notice) => (
                <Line key={notice._id} href={`/teacher/notices?open=${notice._id}`}>
                  <Two top={notice.title} bottom={notice.createdBy} strong={!notice.read} />
                  {notice.needsAck && !notice.acknowledged && <span className="shrink-0 text-[0.8125rem] font-medium text-warning">Needs reply</span>}
                </Line>
              ))}
            </Block>
          )}
        </div>
      </div>
    </>
  );
}
