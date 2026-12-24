import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiData } from "@/api/base";
import { EmptyState, PageHeader } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { SaleCounter } from "@/components/desk/two/sale-counter";
import { EMPTY_CUSTOMER, type Prescribed, type SalePrefill } from "@/components/desk/two/sale-types";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { label, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Admission, MedicationOrder, MedicineDetail, PharmacyHome, PrescriptionToDispense } from "@/lib/types";

export const metadata: Metadata = { title: "Counter sale" };

const ID = /^[a-f\d]{24}$/i;

async function withStock(items: { key: string; name: string; detail: string; medicine: string | null }[]): Promise<Prescribed[]> {
  return Promise.all(
    items.map(async (item) => {
      const stock = item.medicine ? await apiData<MedicineDetail | null>(`/medicines/${item.medicine}`, null) : null;
      return { ...item, medicine: stock?.medicine ?? null, batches: stock?.batches ?? null };
    }),
  );
}

async function fromPrescription(id: string, rxNo?: string): Promise<SalePrefill | null> {
  const home = await load<PharmacyHome>("/home/pharmacy");
  const rx = home.prescriptions.find((p) => p.consultation === id) ?? (await apiData<PrescriptionToDispense[]>("/prescriptions/to-dispense", [], { q: rxNo })).find((p) => p.consultation === id);
  if (!rx) return null;
  const items = await withStock(rx.items.map((item, i) => ({
    key: `rx-${i}`,
    name: `${item.name} ${item.strength}`.trim(),
    medicine: item.medicine,
    detail: [item.dose, item.frequency, item.timing, item.durationDays && `${item.durationDays} days`, item.instructions].filter(Boolean).join(", "),
  })));
  return {
    customer: { ...EMPTY_CUSTOMER, kind: "patient", patient: rx.patient, consultation: id, name: rx.patient.name, phone: rx.patient.phone, prescriberName: rx.doctor.name },
    source: `${rx.rxNo}, ${rx.doctor.name}`,
    items,
    dispensed: rx.dispensed,
  };
}

async function fromAdmission(id: string): Promise<SalePrefill> {
  const [stay, orders] = await Promise.all([load<Admission>(`/admissions/${id}`), load<MedicationOrder[]>(`/admissions/${id}/medication-orders`)]);
  if (stay.status === "discharged") notFound();
  const items = await withStock(orders.map((o) => ({
    key: `order-${o._id}`,
    name: o.name,
    medicine: o.medicine,
    detail: [o.dose, label(o.route), o.asNeeded ? "when needed" : o.times.join(", "), o.instructions].filter(Boolean).join(", "),
  })));
  return {
    customer: { ...EMPTY_CUSTOMER, kind: "inpatient", patient: stay.patient, name: stay.patient.name, phone: stay.patient.phone, admission: { _id: stay._id, ipdNo: stay.ipdNo, place: `${stay.ward.name} ${stay.bed.label}` } },
    source: stay.ipdNo,
    items,
    dispensed: false,
  };
}

export default async function SalePage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("sales", "create");
  const { rx, no, admission } = await searchParams;
  const stay = admission && ID.test(admission) ? admission : "";
  const consultation = !stay && rx && ID.test(rx) ? rx : "";
  const [prefill, list] = await Promise.all([
    stay ? fromAdmission(stay) : consultation ? fromPrescription(consultation, no) : null,
    stay || consultation ? [] : apiData<PrescriptionToDispense[]>("/prescriptions/to-dispense", []),
  ]);
  const waiting = list.filter((p) => !p.dispensed).slice(0, 12).map((p) => ({ consultation: p.consultation, rxNo: p.rxNo, signedAt: p.signedAt, dispensed: p.dispensed, patient: p.patient.name, doctor: p.doctor.name, items: p.items.length }));

  return (
    <>
      <PageHeader title={stay ? "Medicines for an inpatient" : consultation ? "Dispense a prescription" : "Counter sale"} />
      {consultation && !prefill && <div className="mb-4 rounded-xl border bg-card"><EmptyState title="This prescription was not found" text="Search the patient on the Pharmacy page to find older ones. You can still sell the medicines below by choosing the patient." /></div>}
      <SaleCounter key={stay || consultation || "counter"} today={todayIST()} userId={me._id} prefill={prefill} waiting={waiting} canCollect={can(me, "payments", "create")} />
    </>
  );
}
