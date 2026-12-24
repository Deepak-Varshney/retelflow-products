import type { Metadata } from "next";
import { FileX2 } from "lucide-react";
import { api } from "@/api/base";
import { AccessGate } from "@/components/clinical/patient-finder";
import { ChartView } from "@/components/clinical/chart-view";
import { EmptyState } from "@/components/kit";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { PatientChart } from "@/lib/types";

export const metadata: Metadata = { title: "Chart" };

export default async function ChartPage({ params }: { params: Promise<{ patientId: string }> }) {
  const me = await requireAccess("clinical");
  const { patientId } = await params;
  const chart = await api<PatientChart>(`/patients/${encodeURIComponent(patientId)}/chart`);
  if (chart.success) return <ChartView key={patientId} chart={chart.data} editable={can(me, "clinical", "update")} />;
  if (/give a reason/i.test(chart.message)) return <AccessGate patient={patientId} />;
  return <EmptyState icon={FileX2} title="This chart did not open" text={chart.message} />;
}
