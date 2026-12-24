import type { Metadata } from "next";
import { headers } from "next/headers";
import { load } from "@/components/desk/one/load";
import { Paper, PrintNote, RollHead } from "@/components/desk/one/paper";
import { clock, patientMeta } from "@/components/desk/one/text";
import { apiData } from "@/api/base";
import { can } from "@/lib/can";
import { money, time, weekdayDate, roomLabel } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AppointmentRow, Doctor, HospitalSettings } from "@/lib/types";

export const metadata: Metadata = { title: "Token" };

export default async function PrintTokenPage({ params }: { params: Promise<{ appointmentId: string }> }) {
  const me = await requireAccess("appointments");
  const { appointmentId } = await params;
  const [visit, h] = await Promise.all([load<AppointmentRow>(`/appointments/${appointmentId}`), headers()]);
  const doctor = can(me, "doctors") ? await apiData<Doctor | null>(`/doctors/${visit.doctor._id}`, null) : null;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${host}${visit.trackPath}`;
  const settings = me.org.settings as Partial<HospitalSettings>;
  return (
    <Paper size="token">
      <RollHead org={me.org} />
      <div className="text-center">
        <p>{visit.tokenLabel ? "Your token" : "Booked for"}</p>
        <p className="font-display text-[44px] leading-tight font-semibold tabular-nums">{visit.tokenLabel ?? (visit.slot ? clock(visit.slot) : "-")}</p>
        <p className="text-sm font-semibold">{visit.doctor.name}</p>
        <p>{[doctor?.department, doctor?.room && roomLabel(doctor.room)].filter(Boolean).join(", ")}</p>
      </div>
      <div className="mt-2 border-t border-dashed border-black pt-2">
        <p className="font-semibold">{visit.patient.name}</p>
        <p>{patientMeta(visit.patient)}</p>
        <p>{weekdayDate(visit.date)}{visit.arrivedAt ? `, ${time(visit.arrivedAt)}` : ""}</p>
        {visit.feePaise > 0 && <p>Fee {money(visit.feePaise)}, {visit.feePaid ? "paid" : "to be paid"}</p>}
      </div>
      <div className="mt-2 border-t border-dashed border-black pt-2 text-center">
        <p>See your place in the queue on your phone:</p>
        <p className="font-semibold break-all">{link}</p>
      </div>
      <PrintNote text={settings.printFooter} />
    </Paper>
  );
}
