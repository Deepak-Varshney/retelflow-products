"use client";

import Link from "next/link";
import { remindFollowUp } from "@/actions/appointments";
import { ActionButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { shortDate, todayIST, weekdayDate } from "@/lib/format";
import type { FollowUpDue } from "@/lib/types";
import { settled } from "./keyed";
import { phoneText } from "./text";

export function FollowUps({ items }: { items: FollowUpDue[] }) {
  const today = todayIST();
  return (
    <ul className="divide-y">
      {items.map((f) => (
        <li key={f.consultation} className="px-4 py-2.5 lg:px-5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <Link href={`/patients/${f.patient._id}`} className="min-w-0 truncate font-medium hover:underline">{f.patient.name}</Link>
            <span className="shrink-0 text-xs text-muted-foreground">{f.followUpOn === today ? "Today" : weekdayDate(f.followUpOn)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-xs text-muted-foreground">{f.doctor.name}, <a href={`tel:${f.patient.phone}`} className="text-foreground hover:underline">{phoneText(f.patient.phone)}</a></p>
            {f.booked ? (
              <span className="shrink-0 text-xs font-medium text-success">Booked</span>
            ) : (
              <span className="flex shrink-0 items-center gap-1">
                <ActionButton variant="ghost" size="sm" disabled={f.remindedAt?.slice(0, 10) === today} action={() => settled(remindFollowUp(f.consultation))} successMessage="Reminder prepared">{f.remindedAt ? `Reminded ${shortDate(f.remindedAt)}` : "Remind"}</ActionButton>
                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/appointments?patient=${f.patient._id}&date=${f.followUpOn < today ? today : f.followUpOn}`} />}>Book</Button>
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
