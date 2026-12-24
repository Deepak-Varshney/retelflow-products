import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BedDouble, CalendarPlus, Pencil, ReceiptText, Ticket } from "lucide-react";
import { apiData } from "@/api/base";
import { Wristband } from "@/components/clinical/wristband";
import { doctorOptions } from "@/components/desk/one/doctor-choice";
import { EMPTY, load } from "@/components/desk/one/load";
import { EditPatient } from "@/components/desk/one/register-patient";
import { clock, phoneText } from "@/components/desk/one/text";
import { TokenDialog } from "@/components/desk/one/token-dialog";
import { Detail, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money, todayIST, weekdayDate } from "@/lib/format";
import { getMe } from "@/lib/session";
import type { Doctor, PatientDesk, QueueBoard } from "@/lib/types";

export const metadata: Metadata = { title: "Patient" };

const row = "flex min-h-14 items-center gap-3 px-4 py-2 text-sm lg:px-5";
const none = (text: string) => <p className="px-4 pt-2 pb-5 text-sm text-muted-foreground lg:px-5">{text}</p>;

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([getMe(), params]);
  const token = can(me, "appointments", "create");
  if (!can(me, "patients") || !(token || can(me, "bills"))) redirect("/");
  const today = todayIST();
  const [desk, doctors, board, jar] = await Promise.all([
    load<PatientDesk>(`/patients/${id}`),
    token ? apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { active: true, limit: 100 }) : { ...EMPTY, items: [] as Doctor[] },
    token ? apiData<QueueBoard>("/queue", { date: today, doctors: [] }, { date: today }) : undefined,
    cookies(),
  ]);
  const { patient } = desk;
  const stay = desk.admissions.find((a) => a.status !== "discharged");
  const openCharges = desk.openCharges.filter((c) => !c.admission);
  const openTotal = openCharges.reduce((sum, c) => sum + c.totalPaise, 0);
  const canBill = can(me, "bills", "create");

  return (
    <>
      <PageHeader title={patient.name} description={stay ? <>Admitted, {stay.ward.name}, bed {stay.bed.label}. <Link href={`/admissions/${stay._id}`} className="font-medium text-brand hover:underline">Open the stay</Link></> : `Registered ${date(patient.createdAt)}`}>
        {token && <TokenDialog patient={patient} doctors={doctorOptions(doctors.items, today, board)} today={today} printTokens={jar.get("print-tokens")?.value !== "no"} canBill={canBill} trigger={<Button size="lg"><Ticket />Give token</Button>} />}
        {token && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/appointments?patient=${patient._id}`} />}><CalendarPlus />Book</Button>}
        {!stay && can(me, "admissions", "create") && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/admissions/new?patient=${patient._id}`} />}><BedDouble />Admit</Button>}
        {canBill && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/billing/new?patient=${patient._id}`} />}><ReceiptText />New bill</Button>}
      </PageHeader>
      <div className="sticky top-[3.75rem] z-10 mb-4 lg:static"><Wristband patient={patient} /></div>

      <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Panel title="To collect">
            <p className="font-display text-3xl font-semibold tabular-nums">{money(Math.max(0, desk.balancePaise))}</p>
            <p className="mt-1 text-sm text-muted-foreground">{desk.balancePaise > 0 ? "Unpaid on earlier bills" : desk.balancePaise < 0 ? `${money(-desk.balancePaise)} is to be given back` : "Nothing is due on earlier bills"}</p>
            {openCharges.length > 0 && (
              <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-sm">
                <span>{openCharges.length === 1 ? "1 charge" : `${openCharges.length} charges`} not billed yet, {money(openTotal)}</span>
                {canBill && <Link href={`/billing/new?patient=${patient._id}`} className="inline-flex min-h-11 shrink-0 items-center font-medium text-brand hover:underline lg:min-h-0">Bill now</Link>}
              </div>
            )}
          </Panel>
          <Panel title="Details" action={can(me, "patients", "update") && <EditPatient patient={patient} trigger={<Button variant="ghost" size="sm"><Pencil />Edit</Button>} />}>
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Phone"><a href={`tel:${patient.phone}`} className="hover:underline">{phoneText(patient.phone)}</a></Detail>
              <Detail label="Second phone">{phoneText(patient.altPhone)}</Detail>
              <Detail label="Date of birth">{patient.dob ? date(patient.dob) : `Not known, ${patient.age}`}</Detail>
              <Detail label="Blood group">{patient.bloodGroup ?? "Not known"}</Detail>
              <Detail label="Guardian or relative">{patient.guardianName}</Detail>
              <Detail label="Messages">{patient.messageConsent ? "Agreed" : "Not agreed"}</Detail>
              <div className="col-span-2"><Detail label="Address">{[patient.address, patient.city, patient.pincode].filter(Boolean).join(", ")}</Detail></div>
            </dl>
          </Panel>
        </div>
        <div className="grid min-w-0 gap-4">
          <Panel title="Visits" flush>
            {!desk.appointments.length && none("No visits yet.")}
            <ul className="divide-y">
              {desk.appointments.map((v) => (
                <li key={v._id} className={row}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{weekdayDate(v.date)}{v.slot && `, ${clock(v.slot)}`}</p>
                    <p className="truncate text-xs text-muted-foreground">{[v.doctor.name, v.tokenLabel && `token ${v.tokenLabel}`, v.reason].filter(Boolean).join(", ")}</p>
                  </div>
                  <StatusBadge status={v.status} />
                </li>
              ))}
            </ul>
          </Panel>
          {can(me, "bills") && (
            <Panel title="Bills" flush>
              {!desk.bills.length && none("No bills yet.")}
              <ul className="divide-y">
                {desk.bills.map((b) => (
                  <li key={b._id}>
                    <Link href={`/bills/${b._id}`} className={`${row} hover:bg-muted`}>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{b.billNo}</p>
                        <p className="text-xs text-muted-foreground">{date(b.date)}, {b.kind.toUpperCase()}</p>
                      </div>
                      <span className="tabular-nums">{money(b.totalPaise)}</span>
                      <StatusBadge status={b.status === "cancelled" ? "cancelled" : b.payState} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Admissions" flush>
            {!desk.admissions.length && none("Never admitted here.")}
            <ul className="divide-y">
              {desk.admissions.map((a) => (
                <li key={a._id}>
                  <Link href={`/admissions/${a._id}`} className={`${row} hover:bg-muted`}>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{a.ipdNo}</p>
                      <p className="truncate text-xs text-muted-foreground">{date(a.admittedAt)}{a.dischargedAt && ` to ${date(a.dischargedAt)}`}, {a.doctor.name}, {a.ward.name}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
