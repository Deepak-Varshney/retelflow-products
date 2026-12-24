import Link from "next/link";
import { ChevronRight, Coffee } from "lucide-react";
import { AttendanceRing } from "@/components/mobile/attendance";
import { resultText } from "@/components/mobile/report";
import { Block, BlockLink, InkTick, Line, Marker, RuledPage, RuledRow, Two } from "@/components/mobile/ruled";
import { attendanceAdvice, clock, dueText, leaveDays, nearDay, nowMinutes, percentText, say, toMinutes } from "@/components/mobile/say";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/kit/layout";
import { money, roomLabel } from "@/lib/format";
import type { LearnerHome } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HomeworkList } from "./homework-list";

type Lesson = LearnerHome["lessons"][number];
type Place = { home: LearnerHome; base: "/student" | "/parent" };

const linkTo = ({ home, base }: Place, page: string) => `${base}/${page}${base === "/parent" ? `?student=${home.student._id}` : ""}`;

/** The parent's one question: did my child reach school today? */
export function TodaySentence({ home }: { home: LearnerHome }) {
  const name = home.student.name.split(" ")[0];
  const status = home.todayStatus;
  const text = home.closedReason
    ? `No school today: ${home.closedReason}.`
    : status === "present"
      ? `${name} is in school today.`
      : status === "late"
        ? `${name} came late today.`
        : status === "leave"
          ? `${name} is on leave today.`
          : status === "absent"
            ? `${name} was marked absent today.`
            : "Attendance has not been marked yet today.";
  return (
    <Link href={`/parent/attendance?student=${home.student._id}`} className={cn("press flex items-center gap-4 rounded-2xl border bg-card p-4 sm:p-5", status === "absent" && "border-destructive/50 bg-destructive/8")}>
      {(status === "present" || status === "late") && <InkTick draw className="h-10 w-12 shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className={cn("block font-display text-[1.45rem] leading-[1.15] font-bold text-balance", status === "absent" && "text-destructive")}>{text}</span>
        <span className="mt-1 block text-sm text-muted-foreground">
          {status === "absent" ? "If this is wrong, call the school office." : home.attendancePercent === null ? "The year's attendance starts with the first marked day." : <span className={home.attendancePercent < home.minPercent ? "font-medium text-destructive" : undefined}>{percentText(home.attendancePercent)} attendance this year. The minimum is {home.minPercent}%.</span>}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** The student's one question: where do I go next? */
export function NextClass({ home }: { home: LearnerHome }) {
  const now = nowMinutes();
  const next = home.closedReason ? undefined : home.lessons.find((l) => toMinutes(l.end) > now);
  if (!next)
    return (
      <div className="rounded-2xl border bg-card p-4 sm:p-5">
        <p className="font-display text-[1.45rem] leading-tight font-bold">{home.closedReason ?? (home.lessons.length ? "Classes are over for today." : "No classes today.")}</p>
      </div>
    );
  const running = toMinutes(next.start) <= now;
  const wait = toMinutes(next.start) - now;
  return (
    <div className="rounded-2xl bg-primary p-4 text-primary-foreground shadow-[0_14px_28px_-18px_var(--primary)] sm:p-5">
      <p className="text-sm opacity-85">{running ? `Now, until ${clock(next.end)}` : `Next, at ${clock(next.start)}${wait < 60 ? `, in ${wait} min` : ""}`}</p>
      <p className="mt-1 font-display text-[1.8rem] leading-tight font-bold break-words">{next.subject.name}</p>
      <p className="mt-0.5 text-sm opacity-85">{[next.room && roomLabel(next.room), next.teacher.name, next.coveringFor && `for ${next.coveringFor.name}`].filter(Boolean).join(", ")}</p>
    </div>
  );
}

function DayPage({ lessons, closed }: { lessons: Lesson[]; closed: string | null }) {
  const now = nowMinutes();
  if (closed || !lessons.length) return <div className="rounded-xl border bg-card"><EmptyState icon={Coffee} title={closed ?? "No classes today"} /></div>;
  return (
    <RuledPage>
      {lessons.map((l) => {
        const current = now >= toMinutes(l.start) && now < toMinutes(l.end);
        return (
          <RuledRow key={l.period} mark={clock(l.start, true)} now={current} className={now >= toMinutes(l.end) ? "opacity-60" : undefined}>
            <Two top={current ? <Marker>{l.subject.name}</Marker> : l.subject.name} bottom={l.coveringFor ? `${l.teacher.name}, for ${l.coveringFor.name}` : l.teacher.name} />
            {l.room && <span className="shrink-0 text-[0.8125rem] text-muted-foreground">{roomLabel(l.room)}</span>}
          </RuledRow>
        );
      })}
    </RuledPage>
  );
}

function FeesCard({ place }: { place: Place }) {
  const { fees } = place.home;
  if (!fees) return null;
  const owes = fees.balancePaise > 0;
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-normal tracking-normal text-muted-foreground">Fees to pay</h2>
        <p className="font-display text-[1.6rem] leading-tight font-bold tabular-nums">{owes ? money(fees.balancePaise) : "Nothing due"}</p>
        {fees.overduePaise > 0 ? <p className="text-[0.8125rem] font-medium text-destructive tabular-nums">{money(fees.overduePaise)} is overdue</p> : owes && fees.nextDueDate && <p className="text-[0.8125rem] text-muted-foreground">{dueText(fees.nextDueDate, place.home.date)}</p>}
      </div>
      <Button size="lg" variant={owes ? "default" : "outline"} className="h-12 min-w-24 rounded-xl px-5 text-base" nativeButton={false} render={<Link href={linkTo(place, "fees")} />}>{owes ? "Pay" : "Receipts"}</Button>
    </section>
  );
}

/** Everything below the first card. The order follows what each reader needs first. */
export function LearnerBody({ home, base }: Place) {
  const place: Place = { home, base };
  const parent = base === "/parent";
  const paper = home.upcomingPapers[0];
  const attended = home.attendancePercent;
  const day = (
    <section>
      <div className="mb-1.5 flex min-h-9 items-center justify-between px-1"><h2 className="text-[1.05rem] font-semibold">Today</h2><BlockLink href={linkTo(place, "timetable")}>Week</BlockLink></div>
      <DayPage lessons={home.lessons} closed={home.closedReason} />
    </section>
  );
  const homework = (
    <Block title="Homework" action={<BlockLink href={linkTo(place, "homework")}>See all</BlockLink>}>
      {home.homework.length ? <HomeworkList items={home.homework.slice(0, 5)} student={home.student._id} today={home.date} /> : <p className="px-4 py-4 text-sm text-muted-foreground">Nothing is due.</p>}
    </Block>
  );
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="grid gap-6">
        {homework}
        {!parent && day}
        {parent && <FeesCard place={place} />}
      </div>
      <div className="grid gap-6">
        {!parent && (
          <Link href="/student/attendance" className="press flex items-center gap-4 rounded-xl border bg-card p-4">
            <AttendanceRing percent={attended} minimum={home.minPercent} size="size-20" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Attendance</span>
              <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">{attended === null ? attendanceAdvice(null, home.minPercent, 0, 0) : attended < home.minPercent ? `Below the ${home.minPercent}% minimum` : `The minimum is ${home.minPercent}%`}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        )}
        {(paper || home.latestResult) && (
          <Block title="Exams" action={<BlockLink href={linkTo(place, "results")}>Results</BlockLink>}>
            {paper && (
              <Line href={linkTo(place, "results")}>
                <Two top={`Next paper: ${paper.subject.name}`} bottom={paper.exam.name} />
                <span className="shrink-0 text-right text-sm font-medium">{paper.date ? nearDay(paper.date, home.date) : "Date not set"}{paper.startTime && <span className="block text-[0.8125rem] font-normal text-muted-foreground">{clock(paper.startTime)}</span>}</span>
              </Line>
            )}
            {home.latestResult && (
              <Line href={linkTo(place, "results")}>
                <Two top={home.latestResult.exam.name} bottom="Latest result" />
                <span className="shrink-0 text-sm font-medium tabular-nums">{resultText(home.latestResult)}</span>
              </Line>
            )}
          </Block>
        )}
        {parent && day}
        {home.notices.length > 0 && (
          <Block title="Notices" action={<BlockLink href={`${base}/notices`}>See all</BlockLink>}>
            {home.notices.slice(0, 3).map((n) => (
              <Line key={n._id} href={`${base}/notices?open=${n._id}`}>
                <Two top={n.title} bottom={n.createdBy} strong={!n.read} />
                {n.needsAck && !n.acknowledged && <span className="shrink-0 text-[0.8125rem] font-medium text-warning">Needs reply</span>}
              </Line>
            ))}
          </Block>
        )}
        {home.events.length > 0 && (
          <Block title="Coming up">
            {home.events.slice(0, 4).map((e) => (
              <Line key={e._id}>
                <Two top={e.title} bottom={say(e.kind)} />
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{leaveDays(e.from, e.to)}</span>
              </Line>
            ))}
          </Block>
        )}
        {!parent && <FeesCard place={place} />}
      </div>
    </div>
  );
}
