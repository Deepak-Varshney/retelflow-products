import type { Metadata } from "next";
import { CheckCircle2, UserPlus } from "lucide-react";
import { EmptyState, LiveRefresh, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { activeStaff, load } from "@/components/desk/one/data";
import { FollowUpButton } from "@/components/desk/one/enquiry-controls";
import { CallButton, LinkButton, WhatsAppButton, say } from "@/components/desk/one/fields";
import { Ledger, LedgerRow } from "@/components/desk/one/ledger";
import { NotMarkedList } from "@/components/desk/one/not-marked";
import { NoAccess } from "@/components/desk/one/states";
import { can } from "@/lib/can";
import { shortDate, weekdayDate } from "@/lib/format";
import { getMe } from "@/lib/session";
import type { OfficeHome } from "@/lib/types";
import Link from "next/link";

export const metadata: Metadata = { title: "Front office" };

export default async function OfficePage() {
  const me = await getMe();
  if (!can(me, "enquiries")) return <NoAccess />;
  const [home, staff] = await Promise.all([load<OfficeHome>("/home/office"), activeStaff(me)]);
  const phones = new Map(staff.map((s) => [s._id, s.phone]));
  const most = Math.max(1, ...home.funnel.map((f) => f.count));
  const jobs = home.sectionsNotMarked.length + home.staffNotMarked + home.coverOpen + home.incompleteRecords;

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Front office" description={weekdayDate(home.date)}>
        {can(me, "enquiries", "create") && <LinkButton href="/enquiries" variant="outline" size="lg">Enquiries</LinkButton>}
        {can(me, "students", "create") && <LinkButton href="/students/new" size="lg"><UserPlus />Admit a student</LinkButton>}
      </PageHeader>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid gap-4">
          {home.followUps.length ? (
            <Ledger title={`Call today, ${home.followUps.length}`}>
              {home.followUps.map((e) => (
                <LedgerRow
                  key={e._id}
                  mark={<span className="text-sm font-medium">{e.followUpOn ? shortDate(e.followUpOn) : ""}</span>}
                  highlight={e.followUpOn === home.date}
                  title={<Link href={`/enquiries/${e._id}`} className="hover:underline">{e.guardianName || e.studentName}</Link>}
                  text={`For ${e.studentName}${e.level ? `, ${e.level.name}` : ""}. ${say(e.stage)}`}
                  action={<><CallButton phone={e.phone} name={e.guardianName} showNumber /><WhatsAppButton phone={e.phone} name={e.guardianName} />{can(me, "enquiries", "update") && <FollowUpButton id={e._id} name={e.guardianName || e.studentName} today={home.date} />}</>}
                />
              ))}
            </Ledger>
          ) : (
            <div className="rounded-xl border bg-card"><EmptyState icon={CheckCircle2} title="No calls due today" text="Enquiries come back here on the follow-up date you set." /></div>
          )}

          {jobs > 0 && (
            <Panel title="Open today" flush>
              <ul className="divide-y divide-(--rule)">
                {home.sectionsNotMarked.length > 0 && (
                  <li className="px-4 py-3 lg:px-5">
                    <p className="font-medium">{home.sectionsNotMarked.length} {home.sectionsNotMarked.length === 1 ? "class is" : "classes are"} not marked</p>
                    <NotMarkedList sections={home.sectionsNotMarked} date={home.date} phones={phones} max={6} />
                  </li>
                )}
                {home.staffNotMarked > 0 && <Job text={`${home.staffNotMarked} staff not marked today`} href="/staff-attendance" label="Mark staff" />}
                {home.coverOpen > 0 && <Job text={`${home.coverOpen} ${home.coverOpen === 1 ? "lesson has" : "lessons have"} no teacher`} href="/substitutions" label="Arrange cover" />}
                {home.incompleteRecords > 0 && <Job text={`${home.incompleteRecords} student ${home.incompleteRecords === 1 ? "record is" : "records are"} incomplete`} href="/reports?tab=records" label="See what is missing" />}
              </ul>
            </Panel>
          )}
        </div>

        <div className="grid gap-4">
          <Panel title="Admissions so far">
            <ul className="grid gap-2.5">
              {home.funnel.map((f) => (
                <li key={f.stage}>
                  <Link href={`/enquiries?stage=${f.stage}`} className="group block py-1.5 text-sm lg:py-0">
                    <span className="flex justify-between gap-3"><span className="group-hover:underline">{say(f.stage)}</span><span className="font-medium tabular-nums">{f.count}</span></span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-brand" style={{ width: `${(f.count / most) * 100}%` }} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Recently admitted" flush action={<LinkButton href="/students" variant="ghost" size="sm">All students</LinkButton>}>
            {home.recentAdmissions.length ? (
              <ul className="divide-y divide-(--rule)">
                {home.recentAdmissions.map((s) => (
                  <li key={s._id}><Link href={`/students/${s._id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-muted lg:px-5"><span className="min-w-0"><span className="block truncate font-medium">{s.name}</span><span className="text-xs text-muted-foreground">{s.admissionNo}</span></span>{s.section ? <span className="shrink-0 text-muted-foreground">{s.section.label}</span> : <StatusBadge status={s.status} />}</Link></li>
                ))}
              </ul>
            ) : <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">New admissions show here.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Job({ text, href, label }: { text: string; href: string; label: string }) {
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-5">
      <p className="font-medium">{text}</p>
      <LinkButton href={href} variant="outline">{label}</LinkButton>
    </li>
  );
}
