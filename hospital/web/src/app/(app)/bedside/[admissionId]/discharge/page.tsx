import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { api } from "@/api/base";
import { DischargeView } from "@/components/clinical/discharge-view";
import { EmptyState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { Admission, DischargeSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Discharge summary" };

export default async function DischargePage({ params }: { params: Promise<{ admissionId: string }> }) {
  const me = await requireAccess("discharge");
  const { admissionId } = await params;
  const path = `/admissions/${encodeURIComponent(admissionId)}`;
  const [admission, summary] = await Promise.all([api<Admission>(path), api<DischargeSummary>(`${path}/discharge`)]);
  if (!admission.success || !summary.success)
    return (
      <EmptyState icon={FileText} title="No discharge summary to show" text={!summary.success ? summary.message : !admission.success ? admission.message : undefined}>
        <Button size="lg" nativeButton={false} render={<Link href={`/bedside/${admissionId}`} />}>Back to bedside</Button>
      </EmptyState>
    );
  return <DischargeView key={admissionId} admission={admission.data} summary={summary.data} editable={can(me, "discharge", "update")} />;
}
