import type { Metadata } from "next";
import Link from "next/link";
import { ChooseBillPatient, CounterBill } from "@/components/desk/one/counter-bill";
import { load } from "@/components/desk/one/load";
import { PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { HospitalSettings, PatientDesk } from "@/lib/types";

export const metadata: Metadata = { title: "New bill" };

export default async function NewBillPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("bills", "create");
  const { patient } = await searchParams;
  const desk = patient ? await load<PatientDesk>(`/patients/${patient}`) : null;
  const { maxDiscountPct = 10 } = me.org.settings as Partial<HospitalSettings>;
  return (
    <>
      <PageHeader title="New bill" description={desk ? "Check the charges, take the money, print." : "For consultations, tests and services at the counter."}>
        {desk && <Button variant="outline" size="lg" nativeButton={false} render={<Link href="/billing/new" />}>Another patient</Button>}
      </PageHeader>
      {desk ? <CounterBill key={desk.patient._id} desk={desk} taxed={Boolean(me.org.gstin)} maxPct={maxDiscountPct} canPay={can(me, "payments", "create")} /> : <ChooseBillPatient />}
    </>
  );
}
