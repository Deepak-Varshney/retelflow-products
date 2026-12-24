"use client";

import { useCallback, useRef } from "react";
import { searchPatients } from "@/actions/patients";
import { searchServices } from "@/actions/billing";
import { Picker, type PickerOption } from "@/components/kit";
import { money } from "@/lib/format";
import type { PatientBand, PatientRow, Service } from "@/lib/types";
import { patientMeta, phoneText } from "./text";

const patientOption = (p: PatientBand): PickerOption => ({ value: p._id, label: p.name, hint: `${patientMeta(p)}, ${phoneText(p.phone)}` });

/** The kit picker, handing back the whole patient. The id is submitted under `name`. */
export function PatientPicker({ name = "patient", defaultPatient, onPick }: { name?: string; defaultPatient?: PatientBand; onPick?: (patient: PatientRow | null) => void }) {
  const seen = useRef(new Map<string, PatientRow>());
  const search = useCallback(async (query: string) => {
    const rows = await searchPatients(query);
    for (const row of rows) seen.current.set(row._id, row);
    return rows.map(patientOption);
  }, []);
  return <Picker name={name} search={search} required placeholder="Phone, name or UHID" defaultOption={defaultPatient && patientOption(defaultPatient)} onPick={(o) => onPick?.(o ? (seen.current.get(o.value) ?? null) : null)} />;
}

export function ServicePicker({ name = "service", onPick }: { name?: string; onPick?: (service: Service) => void }) {
  const seen = useRef(new Map<string, Service>());
  const search = useCallback(async (query: string) => {
    const rows = await searchServices(query);
    for (const row of rows) seen.current.set(row._id, row);
    return rows.map((s) => ({ value: s._id, label: s.name, hint: `${s.code}, ${money(s.pricePaise)}` }));
  }, []);
  return (
    <Picker
      name={name}
      search={search}
      required={!onPick}
      placeholder="Service name or code"
      onPick={(o) => {
        const service = o && seen.current.get(o.value);
        if (service) onPick?.(service);
      }}
    />
  );
}
