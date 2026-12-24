import type { Metadata } from "next";
import { api } from "@/api/base";
import { loadInstitution, PaperPage } from "@/components/desk/two/paper";
import { ReportCardSheet } from "@/components/desk/two/report-card";
import { EmptyState } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { ReportCard } from "@/lib/types";

export const metadata: Metadata = { title: "Report cards" };

export default async function ReportCardsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [me, { exam, section }] = await Promise.all([requireAccess("exams"), searchParams]);
  const [cards, institution] = await Promise.all([api<ReportCard[]>("/report-cards/print", { query: { exam, section } }), loadInstitution()]);
  if (!cards.success || !cards.data.length)
    return <PaperPage><EmptyState title="No report cards to print" text={cards.success ? "Results for this section are not published yet." : cards.message} /></PaperPage>;
  return <PaperPage label="Print all" pages={cards.data.length}>{cards.data.map((card) => <ReportCardSheet key={card._id} card={card} me={me} institution={institution} />)}</PaperPage>;
}
