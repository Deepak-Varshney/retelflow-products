"use client";

import { useState } from "react";
import { ResponsiveDialog } from "@/components/kit";
import type { PatientBand } from "@/lib/types";
import type { DoctorOption } from "./doctor-choice";
import { WalkInDesk } from "./walk-in-desk";

export function TokenDialog({ trigger, ...desk }: { trigger: React.ReactElement; patient: PatientBand; doctors: DoctorOption[]; today: string; printTokens: boolean; canBill: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog trigger={trigger} title="Give a token for today" open={open} onOpenChange={setOpen}>
      <div className="min-h-0 overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"><WalkInDesk {...desk} /></div>
    </ResponsiveDialog>
  );
}
