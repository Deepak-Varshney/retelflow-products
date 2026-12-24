import type { Metadata } from "next";
import Link from "next/link";
import { apiData } from "@/api/base";
import { AdmissionForm } from "@/components/desk/one/admission-form";
import { Notice } from "@/components/desk/one/controls";
import { load } from "@/components/desk/one/load";
import { PageHeader } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { Doctor, PatientDesk, WardBoard } from "@/lib/types";

export const metadata: Metadata = { title: "Admit a patient" };

export default async function NewAdmissionPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("admissions", "create");
  const params = await searchParams;
  const [doctors, board, desk] = await Promise.all([
    load<Paged<Doctor>>("/doctors", { active: true, limit: 100 }),
    load<WardBoard>("/beds/board"),
    params.patient ? apiData<PatientDesk | null>(`/patients/${params.patient}`, null) : null,
  ]);
  const stay = desk?.admissions.find((a) => a.status !== "discharged");
  return (
    <>
      <PageHeader title="Admit a patient" description="The bed is held for this patient as soon as you save." />
      {stay && <Notice className="mb-4">{stay.patient.name} is already admitted in {stay.ward.name}, bed {stay.bed.label}. <Link href={`/admissions/${stay._id}`} className="font-medium underline">Open the stay</Link></Notice>}
      <AdmissionForm
        key={params.patient ?? "new"}
        doctors={doctors.items}
        wards={board.wards}
        start={{ patient: stay ? undefined : desk?.patient, bed: params.bed, doctor: params.doctor, appointment: params.appointment }}
        clinical={can(me, "clinical")}
        canPay={can(me, "payments", "create")}
      />
    </>
  );
}
