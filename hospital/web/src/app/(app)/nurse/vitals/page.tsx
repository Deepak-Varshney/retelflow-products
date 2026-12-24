import type { Metadata } from "next";
import { ServerCrash } from "lucide-react";
import { api } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { VitalsQueue } from "@/components/clinical/vitals-queue";
import { EmptyState, PageHeader } from "@/components/kit";
import { requireAccess } from "@/lib/session";
import type { NurseHome } from "@/lib/types";

export const metadata: Metadata = { title: "OPD vitals" };

export default async function NurseVitalsPage() {
  await requireAccess("vitals", "create");
  const home = await api<NurseHome>("/home/nurse");
  return (
    <>
      <ClinicalRefresh />
      <PageHeader title="OPD vitals" description="Checked in, waiting for the doctor, and no vitals yet." />
      {home.success ? <VitalsQueue rows={home.data.vitalsWaiting} /> : <EmptyState icon={ServerCrash} title="The list did not load" text={home.message} />}
    </>
  );
}
