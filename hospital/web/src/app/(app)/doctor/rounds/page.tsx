import type { Metadata } from "next";
import { BedDouble } from "lucide-react";
import { apiData } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { RoundList } from "@/components/clinical/round-list";
import { EmptyState, PageHeader } from "@/components/kit";
import { requireAccess } from "@/lib/session";
import type { RoundCard } from "@/lib/types";

export const metadata: Metadata = { title: "Rounds" };

export default async function RoundsPage() {
  await requireAccess("clinical");
  const cards = await apiData<RoundCard[]>("/rounds", [], { mine: true });
  return (
    <>
      <ClinicalRefresh />
      <PageHeader title="Rounds" description={cards.length ? `${cards.length} ${cards.length === 1 ? "patient" : "patients"} admitted under you, by ward.` : undefined} />
      {cards.length ? <RoundList cards={cards} /> : <EmptyState icon={BedDouble} title="No inpatients right now" text="Patients admitted under you, or shared with you, appear here." />}
    </>
  );
}
