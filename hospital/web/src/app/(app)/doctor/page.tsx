import type { Metadata } from "next";
import { UserRoundX } from "lucide-react";
import { api } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { DoctorDesk } from "@/components/clinical/doctor-desk";
import { EmptyState } from "@/components/kit";
import { requireAccess } from "@/lib/session";
import type { DoctorHome } from "@/lib/types";

export const metadata: Metadata = { title: "My queue" };

export default async function DoctorPage() {
  await requireAccess("consultations", "create");
  const home = await api<DoctorHome>("/home/doctor");
  return (
    <>
      <ClinicalRefresh />
      {home.success ? <DoctorDesk home={home.data} /> : <EmptyState icon={UserRoundX} title="Your queue did not load" text={home.message} />}
    </>
  );
}
