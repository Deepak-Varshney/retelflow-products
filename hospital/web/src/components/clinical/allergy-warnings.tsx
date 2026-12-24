"use client";

import { ShieldAlert } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { label } from "@/lib/format";
import type { AllergyWarning, PatientBand } from "@/lib/types";
import { Notice } from "./frame";
import { ClinicalSheet } from "./sheet";

/** The check is a text match, so the screen says what it does and never says a medicine is safe. */
export const CHECK_LIMIT = "Matches recorded allergies only. It can miss related medicines.";

export function AllergyWarnings({ warnings }: { warnings: AllergyWarning[] }) {
  if (!warnings.length) return null;
  return (
    <Notice tone="danger" icon={<ShieldAlert />}>
      <ul className="grid gap-1">
        {warnings.map((w, i) => (
          <li key={i}><span className="font-bold">{w.item}</span> matches the recorded allergy to <span className="font-bold">{w.substance}</span>{w.reaction && `, reaction: ${w.reaction}`}{w.severity !== "unknown" && ` (${label(w.severity).toLowerCase()})`}.</li>
        ))}
      </ul>
    </Notice>
  );
}

/** Stops an order that matches an allergy until the doctor writes why it should go ahead. */
export function AllergyReasonSheet({ patient, warnings, open, onOpenChange, reason, onReason, submitLabel, pending, error, onSubmit }: { patient: PatientBand; warnings: AllergyWarning[]; open: boolean; onOpenChange: (open: boolean) => void; reason: string; onReason: (reason: string) => void; submitLabel: string; pending: boolean; error: string; onSubmit: () => void }) {
  return (
    <ClinicalSheet open={open} onOpenChange={onOpenChange} title="Allergy warning" description={CHECK_LIMIT} patient={patient} error={error} pending={pending} disabled={reason.trim().length < 3} submitLabel={submitLabel} onSubmit={onSubmit}>
      <AllergyWarnings warnings={warnings} />
      <label htmlFor="allergy-reason" className="grid gap-1.5 text-sm font-medium">
        Your reason for going ahead
        <Textarea id="allergy-reason" rows={3} maxLength={300} value={reason} onChange={(e) => onReason(e.target.value)} />
      </label>
      <p className="text-sm text-muted-foreground">Go back to change the medicine instead. Your reason is saved with your name.</p>
    </ClinicalSheet>
  );
}
