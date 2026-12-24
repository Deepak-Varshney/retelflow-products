import type { Metadata } from "next";
import Link from "next/link";
import { FileX2 } from "lucide-react";
import { api, apiData } from "@/api/base";
import { ConsultView } from "@/components/clinical/consult-view";
import { EmptyState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { requireAccess } from "@/lib/session";
import type { ConsultScreen, RxTemplate } from "@/lib/types";

export const metadata: Metadata = { title: "Consultation" };

export default async function ConsultPage({ params }: { params: Promise<{ appointmentId: string }> }) {
  await requireAccess("consultations", "create");
  const { appointmentId } = await params;
  const [screen, templates] = await Promise.all([api<ConsultScreen>(`/appointments/${encodeURIComponent(appointmentId)}/consult`), apiData<RxTemplate[]>("/rx-templates", [])]);
  if (!screen.success)
    return (
      <EmptyState icon={FileX2} title="This visit did not open" text={screen.message}>
        <Button size="lg" nativeButton={false} render={<Link href="/doctor" />}>Back to queue</Button>
      </EmptyState>
    );
  return <ConsultView key={appointmentId} screen={screen.data} templates={templates} />;
}
