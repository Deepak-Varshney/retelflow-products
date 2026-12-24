import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiData } from "@/api/base";
import { loadInstitution, PaperPage } from "@/components/desk/two/paper";
import { ReportCardSheet } from "@/components/desk/two/report-card";
import { requireAccess } from "@/lib/session";
import type { ReportCard } from "@/lib/types";

export const metadata: Metadata = { title: "Report card" };

export default async function ReportCardPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("exams"), params]);
  const [card, institution] = await Promise.all([apiData<ReportCard | null>(`/report-cards/${encodeURIComponent(id)}`, null), loadInstitution()]);
  if (!card) notFound();
  return <PaperPage><ReportCardSheet card={card} me={me} institution={institution} /></PaperPage>;
}
