import type { Metadata } from "next";
import { FileX2 } from "lucide-react";
import { api } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { BedsideView } from "@/components/clinical/bedside-view";
import { AccessGate } from "@/components/clinical/patient-finder";
import { EmptyState } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Admission, BedsideChart } from "@/lib/types";

export const metadata: Metadata = { title: "Bedside" };

const TABS = ["now", "medicines", "vitals", "notes", "tests"] as const;

export default async function BedsidePage({ params, searchParams }: { params: Promise<{ admissionId: string }>; searchParams: Promise<Params> }) {
  const me = await requireAccess("clinical");
  const [{ admissionId }, query] = await Promise.all([params, searchParams]);
  const tab = TABS.find((t) => t === query.tab) ?? "now";
  const today = todayIST();
  const date = tab === "medicines" && /^\d{4}-\d{2}-\d{2}$/.test(query.date ?? "") ? query.date! : today;
  const path = `/admissions/${encodeURIComponent(admissionId)}`;
  const chart = await api<BedsideChart>(`${path}/bedside`, { query: { date } });
  if (!chart.success) {
    // The reason is asked for the patient, whose id comes with the stay.
    if (/give a reason/i.test(chart.message)) {
      const stay = await api<Admission>(path);
      if (stay.success) return <AccessGate patient={stay.data.patient._id} />;
    }
    return <EmptyState icon={FileX2} title="This bedside chart did not open" text={chart.message} />;
  }
  const doctor = can(me, "medication-orders", "create");
  return (
    <>
      <BedsideView
        key={admissionId}
        chart={chart.data}
        tab={tab}
        date={date}
        today={today}
        back={doctor ? { href: "/doctor/rounds", label: "Back to rounds" } : { href: "/nurse", label: "Back to ward" }}
        may={{
          me: me._id,
          doses: can(me, "doses", "create"),
          vitals: can(me, "vitals", "create"),
          notes: can(me, "notes", "create"),
          charge: can(me, "charges", "create") && can(me, "services"),
          order: doctor,
          stop: can(me, "medication-orders", "update"),
          tests: can(me, "lab-orders", "create"),
          collect: can(me, "lab-orders", "update"),
          transfer: can(me, "admissions", "update") && can(me, "beds"),
          discharge: can(me, "discharge", "create"),
          allergies: can(me, "clinical", "update"),
        }}
      />
      <ClinicalRefresh seconds={30} />
    </>
  );
}
