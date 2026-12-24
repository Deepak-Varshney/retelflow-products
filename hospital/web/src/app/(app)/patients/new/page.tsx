import type { Metadata } from "next";
import { cookies } from "next/headers";
import { apiData } from "@/api/base";
import { doctorOptions } from "@/components/desk/one/doctor-choice";
import { EMPTY } from "@/components/desk/one/load";
import { RegisterPatient } from "@/components/desk/one/register-patient";
import { PageHeader } from "@/components/kit";
import type { Paged } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Doctor, HospitalSettings, QueueBoard } from "@/lib/types";

export const metadata: Metadata = { title: "Register patient" };

export default async function NewPatientPage() {
  const me = await requireAccess("patients", "create");
  const today = todayIST();
  const token = can(me, "appointments", "create");
  const [doctors, board, jar] = await Promise.all([
    token ? apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { active: true, limit: 100 }) : { ...EMPTY, items: [] as Doctor[] },
    token ? apiData<QueueBoard>("/queue", { date: today, doctors: [] }, { date: today }) : undefined,
    cookies(),
  ]);
  const { privacyNotice } = me.org.settings as Partial<HospitalSettings>;
  return (
    <>
      <PageHeader title="Register patient" description="Start with the phone number. If the patient has been here before, their record appears as you type." />
      <RegisterPatient doctors={doctorOptions(doctors.items, today, board)} today={today} notice={privacyNotice ?? ""} printTokens={jar.get("print-tokens")?.value !== "no"} can={{ token, admit: can(me, "admissions", "create"), bill: can(me, "bills", "create") }} />
    </>
  );
}
