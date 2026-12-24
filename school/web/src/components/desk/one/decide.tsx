"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { decideCorrection, decideStaffLeave } from "@/actions/desk-staff";
import { ActionButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { ReasonButton } from "./client";

export function DecideLeave({ id, name, lessons }: { id: string; name: string; lessons: number }) {
  const [pending, start] = useTransition();
  const approve = () => start(async () => {
    const result = await decideStaffLeave(id, "approved");
    if (!result.success) return void toast.error(result.message ?? "Could not approve. Try again.");
    toast.success(`Leave approved for ${name}`, { description: lessons ? <Link href="/substitutions" className="underline">{lessons} {lessons === 1 ? "lesson needs" : "lessons need"} a teacher</Link> : undefined });
  });
  return (
    <div className="flex gap-2">
      <Button onClick={approve} disabled={pending}><Check />Approve</Button>
      <ReasonButton action={(note) => decideStaffLeave(id, "rejected", note)} label="Reject" title={`Reject leave for ${name}?`} field="Note for them" required={false} confirmLabel="Reject leave" successMessage="Leave rejected" />
    </div>
  );
}

export function DecideCorrection({ id }: { id: string }) {
  return (
    <div className="flex gap-2">
      <ActionButton action={decideCorrection.bind(null, id, "approved")} successMessage="The sheet is corrected"><Check />Approve</ActionButton>
      <ActionButton variant="outline" action={decideCorrection.bind(null, id, "rejected")} successMessage="Correction rejected">Reject</ActionButton>
    </div>
  );
}
