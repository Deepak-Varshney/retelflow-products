import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { CountUp } from "@/components/motion";
import { ChartArea, ChartBars, EmptyState, LiveRefresh, PageHeader, Panel, Stat } from "@/components/kit";
import { ComingUp } from "@/components/desk/one/coming-up";
import { activeStaff, load } from "@/components/desk/one/data";
import { LinkButton } from "@/components/desk/one/fields";
import { Ledger, LedgerRow } from "@/components/desk/one/ledger";
import { NotMarkedList } from "@/components/desk/one/not-marked";
import { NoAccess } from "@/components/desk/one/states";
import { can } from "@/lib/can";
import { shortDate, weekdayDate } from "@/lib/format";
import { getMe } from "@/lib/session";
import type { PrincipalHome } from "@/lib/types";

export const metadata: Metadata = { title: "Morning register" };

export default async function PrincipalPage() {
  const me = await getMe();
  if (!can(me, "reports") || !can(me, "attendance")) return <NoAccess />;
  const [home, staff] = await Promise.all([load<PrincipalHome>("/home/principal"), activeStaff(me)]);
  const phones = new Map(staff.map((s) => [s._id, s.phone]));
  const { students, sectionsNotMarked: open, staff: team, approvals, money, admissions } = home;
  const here = students.present + students.late;
  const away = team.absent + team.leave;
  const waiting = approvals.staffLeaves + approvals.corrections;
  const calm = !open.length && !home.coverOpen && !waiting && !team.notMarked && !admissions.followUpsToday;

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Morning register" description={home.closedReason ? `${weekdayDate(home.date)}. Closed today: ${home.closedReason}` : weekdayDate(home.date)}>
        <LinkButton href="/attendance" variant="outline" size="lg">Attendance</LinkButton>
        {can(me, "notices", "create") && <LinkButton href="/notices" variant="outline" size="lg">Send a notice</LinkButton>}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Students present" value={students.total ? <><CountUp value={here} /><span className="text-base font-normal text-muted-foreground"> of {students.total}</span></> : "-"} hint={students.total ? `${students.absent} absent, ${students.late} late, ${students.leave} on leave` : "No sheet saved yet"} tone={students.absent ? "warning" : "success"} />
        <Stat label="Staff present" value={<>{team.present}<span className="text-base font-normal text-muted-foreground"> of {team.total}</span></>} hint={team.notMarked ? `${team.notMarked} not marked` : `${away} away`} tone={team.notMarked ? "warning" : "default"} />
        {money && <Stat label="Collected today" value={<CountUp value={money.todayPaise} format="money" />} hint={<><CountUp value={money.monthPaise} format="money" /> this month</>} />}
        {money ? <Stat label="Overdue fees" value={<CountUp value={money.overduePaise} format="money" />} hint={<LinkButton href="/fees/dues?overdue=1" variant="link" size="xs" className="h-auto min-h-0 px-0" data-compact>See who owes</LinkButton>} tone={money.overduePaise ? "danger" : "success"} /> : <Stat label="Open enquiries" value={admissions.open} hint={`${admissions.enrolledThisMonth} enrolled this month`} />}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {calm ? (
          <div className="rounded-xl border bg-card"><EmptyState icon={CheckCircle2} title={home.closedReason ? "The campus is closed today" : "Every class is marked and nothing is waiting"} text="New requests and unmarked classes show up here by themselves." /></div>
        ) : (
          <Ledger title="Needs you now">
            {open.length > 0 && (
              <LedgerRow mark={open.length} title={open.length === 1 ? "Class is not marked yet" : "Classes are not marked yet"} action={<LinkButton href="/attendance" variant="outline">All classes</LinkButton>}>
                <NotMarkedList sections={open} date={home.date} phones={phones} />
              </LedgerRow>
            )}
            {home.coverOpen > 0 && <LedgerRow mark={home.coverOpen} title={home.coverOpen === 1 ? "Lesson has no teacher" : "Lessons have no teacher"} text={`${away} staff away today`} action={can(me, "timetable", "update") && <LinkButton href="/substitutions">Arrange cover</LinkButton>} />}
            {waiting > 0 && <LedgerRow mark={waiting} title={waiting === 1 ? "Request waits for you" : "Requests wait for you"} text={[approvals.staffLeaves && `${approvals.staffLeaves} staff leave`, approvals.corrections && `${approvals.corrections} attendance ${approvals.corrections === 1 ? "correction" : "corrections"}`].filter(Boolean).join(", ")} action={<LinkButton href={approvals.staffLeaves ? "/approvals" : "/approvals?tab=corrections"}>Review</LinkButton>} />}
            {team.notMarked > 0 && !home.closedReason && <LedgerRow mark={team.notMarked} title="Staff not marked today" action={can(me, "staff_attendance") && <LinkButton href="/staff-attendance" variant="outline">Mark staff</LinkButton>} />}
            {admissions.followUpsToday > 0 && <LedgerRow mark={admissions.followUpsToday} title={admissions.followUpsToday === 1 ? "Admission call due today" : "Admission calls due today"} text={`${admissions.open} open enquiries, ${admissions.enrolledThisMonth} enrolled this month`} action={can(me, "enquiries") && <LinkButton href="/enquiries?due=today" variant="outline">See calls</LinkButton>} />}
          </Ledger>
        )}
        <ComingUp events={home.events} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Student attendance">
          {home.attendanceTrend.length ? <ChartArea data={home.attendanceTrend.map((d) => ({ label: shortDate(d.date), percent: d.percent }))} series={[{ key: "percent", label: "Present" }]} format="percent" /> : <p className="text-sm text-muted-foreground">The trend appears after a few days of attendance.</p>}
        </Panel>
        {money && (
          <Panel title="Fees collected">
            {home.collectionTrend.length ? <ChartBars data={home.collectionTrend.map((d) => ({ label: shortDate(d.date), amount: d.amountPaise }))} series={[{ key: "amount", label: "Collected" }]} format="money" /> : <p className="text-sm text-muted-foreground">The trend appears after the first receipts.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}
