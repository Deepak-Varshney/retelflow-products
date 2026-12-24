import type { Metadata } from "next";
import { ServerCrash } from "lucide-react";
import { api } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { NurseWard } from "@/components/clinical/nurse-ward";
import { EmptyState } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { NurseHome } from "@/lib/types";

export const metadata: Metadata = { title: "Ward now" };

export default async function NursePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("doses");
  const { ward } = await searchParams;
  const home = await api<NurseHome>("/home/nurse", { query: { ward } });
  return (
    <>
      <ClinicalRefresh />
      {home.success ? <NurseWard home={home.data} /> : <EmptyState icon={ServerCrash} title="The ward list did not load" text={`${home.message} Do not treat this as no doses due.`} />}
    </>
  );
}
