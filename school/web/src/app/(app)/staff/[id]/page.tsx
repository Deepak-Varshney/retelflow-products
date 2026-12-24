import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, Pencil } from "lucide-react";
import { endService } from "@/actions/desk-staff";
import { apiData } from "@/api/base";
import { load } from "@/components/desk/one/data";
import { CallButton, LinkButton, say, TextField, WhatsAppButton } from "@/components/desk/one/fields";
import { LeaveForm } from "@/components/desk/one/leave-form";
import { LoginButton } from "@/components/desk/one/login-button";
import { StaffForm } from "@/components/desk/one/staff-form";
import { DAY_TONES } from "@/components/desk/one/tones";
import { Avatar, Detail, FormDialog, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StaffDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Staff member" };

export default async function StaffMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("staff");
  const { id } = await params;
  const mayLogin = can(me, "users", "create");
  const [staff, { roles }] = await Promise.all([load<StaffDetail>(`/staff/${id}`), mayLogin && can(me, "roles") ? apiData<{ roles: Role[] }>("/roles", { roles: [] }) : { roles: [] as Role[] }]);
  const working = staff.status === "active";
  const editable = can(me, "staff", "update") && working;
  const loginRoles = roles.filter((r) => !["student", "parent"].includes(r.key)).map((r) => ({ value: r.key, label: r.name }));
  loginRoles.sort((a, b) => Number(b.value === "teacher") - Number(a.value === "teacher"));
  const today = todayIST();
  const bySection = [...new Map(staff.assignments.map((a) => [a.section._id, a.section])).values()];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={staff.name} className="size-12 text-base" />
          <div className="min-w-0">
            <h1 className="text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">{staff.name}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><span className="tabular-nums">{staff.staffNo}</span>{staff.designation}{working ? staff.today && <StatusBadge status={staff.today} tone={DAY_TONES[staff.today]}>{say(staff.today)} today</StatusBadge> : <StatusBadge status="left">Left {date(staff.leftOn)}</StatusBadge>}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CallButton phone={staff.phone} name={staff.name} showNumber />
          <WhatsAppButton phone={staff.phone} name={staff.name} />
          {working && can(me, "staff_attendance", "update") && <LeaveForm staff={id} name={staff.name} today={today} balances={staff.balances} trigger={<Button variant="outline"><CalendarPlus />Record leave</Button>} />}
          {editable && <StaffForm staff={staff} today={today} trigger={<Button variant="outline"><Pencil />Edit</Button>} />}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid gap-4">
          {staff.kind === "teaching" && (
            <Panel title="Lessons they teach" flush action={can(me, "timetable") && <LinkButton href={`/timetable?teacher=${id}`} variant="ghost" size="sm">Timetable</LinkButton>}>
              {staff.classTeacherOf.length > 0 && <p className="px-4 pb-3 text-sm lg:px-5">Class teacher of <span className="font-medium">{staff.classTeacherOf.map((s) => s.label).join(", ")}</span></p>}
              {bySection.length ? (
                <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
                  {bySection.map((s) => <li key={s._id} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 px-4 py-2 text-sm lg:px-5"><span className="font-medium">{s.label}</span><span className="text-muted-foreground">{staff.assignments.filter((a) => a.section._id === s._id).map((a) => a.subject.name).join(", ")}</span></li>)}
                </ul>
              ) : <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-5">No subjects given yet.{can(me, "academics", "update") && <> <Link href="/setup/academics?tab=teachers" className="font-medium text-brand hover:underline">Give subjects</Link></>}</p>}
            </Panel>
          )}
          <Panel title="Details">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Detail label="Work">{say(staff.kind)}</Detail>
              <Detail label="Department">{staff.department}</Detail>
              <Detail label="Joined on">{date(staff.joinedOn)}</Detail>
              <Detail label="Qualification">{staff.qualification}</Detail>
              <Detail label="Email">{staff.email}</Detail>
              <div className="col-span-2 sm:col-span-3"><Detail label="Address">{staff.address}</Detail></div>
            </dl>
          </Panel>
        </div>
        <div className="grid gap-4">
          <Panel title="Leave this year"><Balances staff={staff} /></Panel>
          {working && mayLogin && (
            <Panel title="Login">
              <p className="mb-3 text-sm text-muted-foreground">{staff.hasLogin ? "They can sign in." : "They cannot sign in yet."}</p>
              {staff.hasLogin || loginRoles.length ? <LoginButton kind="staff" id={id} name={staff.name} hasLogin={staff.hasLogin} page={`/staff/${id}`} roles={loginRoles} /> : <p className="text-sm">Add roles before making a login.</p>}
            </Panel>
          )}
          {editable && (
            <Panel title="Leaving the job">
              <p className="mb-3 text-sm text-muted-foreground">Move their lessons and class first. Their login stops and past records stay.</p>
              <FormDialog trigger={<Button variant="destructive">End service</Button>} title={`End service for ${staff.name}?`} action={endService.bind(null, id)} submitLabel="End service" successMessage="Service ended"><TextField label="Last day" name="leftOn" type="date" defaultValue={today} required /></FormDialog>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

function Balances({ staff }: { staff: StaffDetail }) {
  return (
    <ul className="grid gap-3">
      {staff.balances.map((b) => (
        <li key={b.type} className="text-sm">
          <div className="flex justify-between"><span>{say(b.type)}</span><span className="tabular-nums">{b.type === "unpaid" ? `${b.used} taken` : `${b.used} of ${b.allowed}`}</span></div>
          {b.allowed > 0 && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={b.used > b.allowed ? "h-full bg-destructive" : "h-full bg-brand"} style={{ width: `${Math.min(100, (b.used / b.allowed) * 100)}%` }} /></div>}
        </li>
      ))}
    </ul>
  );
}
