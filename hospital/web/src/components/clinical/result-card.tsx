"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { markSeen } from "@/actions/consult";
import { Button } from "@/components/ui/button";
import type { LabOrder } from "@/lib/types";
import { useAct } from "./act";
import { LabCard } from "./lab-card";
import { Wristband } from "./wristband";

/** A result waiting for its doctor. Critical values open by themselves. */
export function ResultCard({ order }: { order: LabOrder }) {
  const { pending, error, act } = useAct();
  return (
    <LabCard
      order={order}
      startOpen={order.hasCritical || order.hasAbnormal}
      header={<div className="px-3 pt-3"><Wristband patient={order.patient} size="sm" /></div>}
      actions={
        <>
          {error && <p role="alert" className="w-full text-sm font-medium text-warning">{error}</p>}
          <Button size="lg" className="flex-1" disabled={pending} onClick={() => act(() => markSeen(order._id), () => void toast.success(`Marked as seen, ${order.patient.name}`))}><Check />{pending ? "Saving" : "Mark as seen"}</Button>
          <Button variant="outline" size="lg" className="flex-1" nativeButton={false} render={<Link href={order.admission ? `/bedside/${order.admission}` : `/chart/${order.patient._id}`} />}>{order.admission ? "Bedside" : "Chart"}</Button>
        </>
      }
    />
  );
}
