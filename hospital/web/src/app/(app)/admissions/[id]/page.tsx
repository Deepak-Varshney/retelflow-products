import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, Check, Pencil, Plus } from "lucide-react";
import { apiData } from "@/api/base";
import { Wristband } from "@/components/clinical/wristband";
import { EMPTY, load } from "@/components/desk/one/load";
import { CollectMoney, FinalBill, RefundMoney } from "@/components/desk/one/money-fields";
import { PaymentList } from "@/components/desk/one/payment-list";
import { RunningBillLines } from "@/components/desk/one/running-bill";
import { AddCharge, EditStay, LeaveHospital, TransferBed } from "@/components/desk/one/stay-actions";
import { phoneText } from "@/components/desk/one/text";
import { Detail, LiveRefresh, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, label, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Admission, Bill, Doctor, HospitalSettings, RunningBill, WardBoard } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Admission" };

function Step({ n, done, title, text, children }: { n: number; done: boolean; title: string; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums", done ? "border-transparent bg-success/12 text-success" : "text-muted-foreground")}>{done ? <><Check className="size-4" /><span className="sr-only">Done</span></> : n}</span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{text}</p>
        {children && <div className="mt-2 flex flex-wrap gap-2">{children}</div>}
      </div>
    </li>
  );
}

export default async function AdmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("admissions");
  const { id } = await params;
  const page = `/admissions/${id}`;
  const update = can(me, "admissions", "update");
  const seeBill = can(me, "bills") || can(me, "admissions", "create");
  const addCharge = can(me, "charges", "create");
  const [stay, running] = await Promise.all([load<Admission>(`/admissions/${id}`), seeBill ? apiData<RunningBill | null>(`/admissions/${id}/running-bill`, null) : null]);
  const here = stay.status !== "discharged";
  const [doctors, board, bill] = await Promise.all([
    here && (update || addCharge) ? apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { active: true, limit: 100 }) : { items: [] as Doctor[] },
    here && update ? apiData<WardBoard | null>("/beds/board", null) : null,
    stay.finalBill && can(me, "bills") ? apiData<Bill | null>(`/bills/${stay.finalBill}`, null) : null,
  ]);
  const { maxDiscountPct = 10 } = me.org.settings as Partial<HospitalSettings>;
  const billing = can(me, "bills", "create") && can(me, "bills", "update");
  const pay = can(me, "payments", "create");
  const open = here && !stay.finalBill;
  const due = bill ? Math.max(0, bill.balancePaise) : 0;
  const target = { admission: stay._id };

  return (
    <>
      {here && <LiveRefresh seconds={30} />}
      <PageHeader title={<span className="flex flex-wrap items-center gap-2.5">{stay.ipdNo}<StatusBadge status={stay.status} /></span>} description={`${stay.ward.name}, bed ${stay.bed.label}. Admitted ${dateTime(stay.admittedAt)}, day ${stay.dayCount}.`}>
        {open && addCharge && <AddCharge patient={stay.patient._id} admission={stay._id} admittedOn={stay.admittedAt.slice(0, 10)} doctors={doctors.items} trigger={<Button size="lg"><Plus />Add charge</Button>} />}
        {open && update && board && <TransferBed admission={stay._id} wards={board.wards} trigger={<Button variant="outline" size="lg"><ArrowLeftRight />Move bed</Button>} />}
        {can(me, "clinical") && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/bedside/${stay._id}`} />}>Bedside chart</Button>}
      </PageHeader>
      <div className="mb-4"><Wristband patient={stay.patient} /></div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="order-2 grid min-w-0 gap-4 lg:order-1">
          {running && !bill && (
            <Panel title={stay.finalBill ? "Charges on the final bill" : "Running bill"} flush>
              <RunningBillLines bill={running} page={page} canCancel={open && can(me, "charges", "delete")} />
            </Panel>
          )}
          {bill && (
            <Panel title={`Final bill ${bill.billNo}`} action={<StatusBadge status={bill.payState} />}>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Detail label="Total"><span className="font-display text-lg font-semibold tabular-nums">{money(bill.totalPaise)}</span></Detail>
                <Detail label="Deposit used">{money(bill.depositAppliedPaise)}</Detail>
                <Detail label="Paid in all">{money(bill.paidPaise - bill.refundedPaise)}</Detail>
                <Detail label="To collect"><span className="font-display text-lg font-semibold tabular-nums">{money(due)}</span></Detail>
              </dl>
              <Button variant="outline" size="lg" className="mt-4" nativeButton={false} render={<Link href={`/bills/${bill._id}`} />}>Open the bill</Button>
            </Panel>
          )}
          <Panel title="Beds used" flush>
            <ul className="divide-y">
              {[...stay.stays].reverse().map((s) => (
                <li key={`${s.bed}-${s.from}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm lg:px-5">
                  <span>{s.ward.name}, bed {s.bedLabel}<span className="block text-xs text-muted-foreground">{dateTime(s.from)} to {s.to ? dateTime(s.to) : "now"}</span></span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{money(s.ratePaise)} a day</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="order-1 grid min-w-0 gap-4 lg:order-2">
          <Panel title={here ? "Steps to go home" : "Discharge"}>
            <ol className="grid gap-4">
              <Step n={1} done={stay.status !== "admitted"} title="Doctor signs the summary" text={stay.status === "admitted" ? "Waiting for the doctor." : stay.dischargeType ? `Signed. ${label(stay.dischargeType)}.` : "Signed."} />
              <Step n={2} done={Boolean(stay.finalBill)} title="Final bill" text={stay.finalBill ? (bill ? `${bill.billNo}, ${money(bill.totalPaise)}` : "Made.") : stay.status === "admitted" ? "Opens after the summary is signed." : "Fixes all charges and uses the deposit."}>
                {open && stay.status === "discharge_ready" && billing && running && <FinalBill admission={stay._id} totalPaise={running.totalPaise} depositPaise={running.depositPaise} maxPct={maxDiscountPct} trigger={<Button size="lg">Make final bill</Button>} />}
              </Step>
              <Step n={3} done={Boolean(bill) && due === 0} title="Settle the balance" text={bill ? (due ? `${money(due)} is due.` : bill.balancePaise < 0 ? `${money(-bill.balancePaise)} to give back.` : "Nothing is due.") : "After the final bill."}>
                {bill && due > 0 && pay && <CollectMoney target={{ bill: bill._id }} duePaise={due} title={`Collect on ${bill.billNo}`} trigger={<Button size="lg">Collect {money(due)}</Button>} />}
                {bill && stay.depositPaise > 0 && can(me, "refunds", "create") && <RefundMoney target={target} maxPaise={stay.depositPaise} title="Give back the leftover deposit" trigger={<Button variant="outline" size="lg">Refund deposit {money(stay.depositPaise)}</Button>} />}
              </Step>
              <Step n={4} done={!here} title="Patient leaves" text={stay.dischargedAt ? `Left ${dateTime(stay.dischargedAt)}.` : "Frees the bed for cleaning."}>
                {here && update && stay.status === "discharge_ready" && stay.finalBill && (bill || !can(me, "bills")) && <LeaveHospital admission={stay._id} name={stay.patient.name} duePaise={bill ? due : null} trigger={<Button variant={due ? "outline" : "default"} size="lg">Discharge and release bed</Button>} />}
              </Step>
            </ol>
          </Panel>
          {running && (
            <Panel title="Deposits" flush action={open && pay && <CollectMoney target={target} title="Take a deposit" trigger={<Button variant="outline" size="sm"><Plus />Take deposit</Button>} />}>
              <PaymentList payments={running.deposits} empty="No deposit taken yet." />
            </Panel>
          )}
          <Panel title="Doctors and attendant" action={here && update && <EditStay admission={stay} doctors={doctors.items} trigger={<Button variant="ghost" size="sm"><Pencil />Edit</Button>} />}>
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Main doctor">{stay.doctor.name}</Detail>
              <Detail label="Also treating">{stay.coDoctors.map((d) => d.name).join(", ")}</Detail>
              <Detail label="Attendant">{[stay.attendant.name, stay.attendant.relation].filter(Boolean).join(", ")}</Detail>
              <Detail label="Attendant's phone">{stay.attendant.phone && <a href={`tel:${stay.attendant.phone}`} className="hover:underline">{phoneText(stay.attendant.phone)}</a>}</Detail>
              <div className="col-span-2"><Detail label="Reason for admission">{stay.reason}</Detail></div>
              <Detail label="Patient record"><Link href={`/patients/${stay.patient._id}`} className="text-brand hover:underline">{stay.patient.uhid}</Link></Detail>
              {stay.dischargedAt && <Detail label="Discharged">{date(stay.dischargedAt)}</Detail>}
            </dl>
          </Panel>
        </div>
      </div>
    </>
  );
}
