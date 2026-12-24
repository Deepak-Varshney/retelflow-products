"use client";

import { useCallback, useRef } from "react";
import { searchInpatients, searchSalePatients } from "@/actions/pharmacy";
import { Wristband } from "@/components/clinical/wristband";
import { FormField, Picker } from "@/components/kit";
import { Input } from "@/components/ui/input";
import type { AdmissionRow, PatientRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EMPTY_CUSTOMER, type SaleCustomer, type SaleKind } from "./sale-types";

const KINDS: { value: SaleKind; label: string }[] = [
  { value: "walk_in", label: "Walk-in" },
  { value: "patient", label: "Our patient" },
  { value: "inpatient", label: "Inpatient" },
];

/** Who the medicines are for. A prescription or ward order fixes the patient. */
export function SaleCustomerPanel({ customer, onChange, onAdmission, fixed, source, needsPrescriber }: { customer: SaleCustomer; onChange: (next: SaleCustomer) => void; onAdmission: (row: AdmissionRow) => void; fixed: boolean; source: string; needsPrescriber: boolean }) {
  const patients = useRef(new Map<string, PatientRow>());
  const stays = useRef(new Map<string, AdmissionRow>());

  const findPatients = useCallback(async (query: string) => {
    const rows = await searchSalePatients(query);
    for (const row of rows) patients.current.set(row._id, row);
    return rows.map((p) => ({ value: p._id, label: `${p.name}, ${p.age}`, hint: p.admitted ? `${p.uhid}, admitted` : p.uhid }));
  }, []);
  const findStays = useCallback(async (query: string) => {
    const rows = await searchInpatients(query);
    for (const row of rows) stays.current.set(row._id, row);
    return rows.map((a) => ({ value: a._id, label: `${a.patient.name}, ${a.patient.age}`, hint: `${a.ipdNo}, ${a.ward.name} ${a.bed.label}` }));
  }, []);

  const set = (change: Partial<SaleCustomer>) => onChange({ ...customer, ...change });
  const pickPatient = (id?: string) => {
    const patient = id ? patients.current.get(id) : null;
    set({ patient: patient ?? null, name: patient?.name ?? "", phone: patient?.phone ?? "" });
  };
  const pickStay = (id?: string) => {
    const row = id ? stays.current.get(id) : null;
    if (row) onAdmission(row);
    else set({ patient: null, admission: null, name: "", phone: "" });
  };

  return (
    <div className="grid gap-3">
      {!fixed && (
        <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Who is buying">
          {KINDS.map((k) => (
            <button key={k.value} type="button" aria-pressed={customer.kind === k.value} onClick={() => k.value !== customer.kind && onChange({ ...EMPTY_CUSTOMER, kind: k.value })} className={cn("press h-10 flex-1 cursor-pointer rounded-md px-3 text-sm text-muted-foreground lg:h-8 lg:flex-none", customer.kind === k.value && "bg-card font-medium text-foreground shadow-xs")}>{k.label}</button>
          ))}
        </div>
      )}

      {!fixed && customer.kind === "patient" && <Picker key="patient" name="patient" search={findPatients} placeholder="Name, phone or UHID" defaultOption={customer.patient ? { value: customer.patient._id, label: customer.patient.name, hint: customer.patient.uhid } : undefined} onPick={(o) => pickPatient(o?.value)} />}
      {!fixed && customer.kind === "inpatient" && <Picker key="stay" name="admission" search={findStays} placeholder="Patient name, IPD number or phone" defaultOption={customer.admission && customer.patient ? { value: customer.admission._id, label: customer.patient.name, hint: customer.admission.ipdNo } : undefined} onPick={(o) => pickStay(o?.value)} />}
      {customer.patient && <Wristband patient={customer.patient} size="sm" meta={customer.admission ? `${customer.admission.ipdNo}, ${customer.admission.place}` : source || undefined} />}

      {customer.kind === "walk_in" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Customer name" name="customerName"><Input id="customerName" autoComplete="off" value={customer.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} className="h-9" /></FormField>
          <FormField label="Phone" name="customerPhone"><Input id="customerPhone" type="tel" autoComplete="off" value={customer.phone} maxLength={16} onChange={(e) => set({ phone: e.target.value })} className="h-9" /></FormField>
        </div>
      )}

      {customer.kind !== "inpatient" && !customer.consultation && (
        <details open={needsPrescriber || Boolean(customer.prescriberName)} className="group">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground hover:text-foreground lg:min-h-8">
            {needsPrescriber ? <span className="font-medium text-warning">Prescriber needed for Schedule H and H1</span> : "Prescribed by an outside doctor"}
          </summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <FormField label="Doctor's name" name="prescriberName"><Input id="prescriberName" autoComplete="off" value={customer.prescriberName} maxLength={100} onChange={(e) => set({ prescriberName: e.target.value })} className="h-9" /></FormField>
            <FormField label="Doctor's address" name="prescriberAddress"><Input id="prescriberAddress" autoComplete="off" value={customer.prescriberAddress} maxLength={200} onChange={(e) => set({ prescriberAddress: e.target.value })} className="h-9" /></FormField>
          </div>
        </details>
      )}
    </div>
  );
}
