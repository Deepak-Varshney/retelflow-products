import type { Metadata } from "next";
import { Detail, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { DoctorForm } from "@/components/desk/two/doctor-form";
import { LeaveEditor, ScheduleEditor } from "@/components/desk/two/doctor-hours";
import { load } from "@/components/desk/two/load";
import { loadLogins } from "@/components/desk/two/logins";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Doctor } from "@/lib/types";

export const metadata: Metadata = { title: "Doctor" };

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("doctors"), params]);
  const editable = can(me, "doctors", "update");
  const [doctor, logins] = await Promise.all([load<Doctor>(`/doctors/${id}`), editable ? loadLogins(me) : null]);
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{doctor.name}{!doctor.active && <StatusBadge status="inactive">Not seeing patients</StatusBadge>}</span>} description={[doctor.qualification, doctor.department].filter(Boolean).join(", ")}>
        {editable && <DoctorForm doctor={doctor} logins={logins} trigger={<Button variant="outline">Edit details</Button>} />}
      </PageHeader>
      <div className="grid gap-4">
        <Panel>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Detail label="Registration">{doctor.regNo}<span className="block text-xs text-muted-foreground">{doctor.regCouncil}</span></Detail>
            <Detail label="Tokens read">{doctor.tokenCode}-1, {doctor.tokenCode}-2</Detail>
            <Detail label="Room">{doctor.room}</Detail>
            <Detail label="OPD fee">{money(doctor.opdFeePaise)}</Detail>
            <Detail label="Follow-up fee">{money(doctor.followUpFeePaise)}<span className="block text-xs text-muted-foreground">within {doctor.followUpDays} days</span></Detail>
            <Detail label="Login">{doctor.user?.name ?? <span className="font-medium text-warning">Not linked, so this doctor cannot see their queue</span>}</Detail>
          </dl>
        </Panel>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <ScheduleEditor doctor={doctor._id} schedule={doctor.schedule} slotMinutes={doctor.slotMinutes} editable={editable} />
          <LeaveEditor doctor={doctor._id} leaves={doctor.leaves} today={todayIST()} editable={editable} />
        </div>
      </div>
    </>
  );
}
