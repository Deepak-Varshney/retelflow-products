"use client";

import { useOptimistic, useTransition } from "react";
import { Check, CircleCheckBig, Hand, UserRound } from "lucide-react";
import { toast } from "sonner";
import { updateRequest } from "@/actions/requests";
import { ConfirmButton, EmptyState, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { time } from "@/lib/format";
import { LABELS, type GuestRequest, type RequestStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Age, RoomPlate } from "./bits";
import { REQUEST_ICONS } from "./helpers";

export function RequestList({ items, done, canUpdate, canCancel }: { items: GuestRequest[]; done: boolean; canUpdate: boolean; canCancel: boolean }) {
  const [list, change] = useOptimistic(items, (all: GuestRequest[], next: { id: string; status: RequestStatus }) =>
    all.map((r) => (r._id === next.id ? { ...r, status: next.status } : r)).filter((r) => done || r.status === "open" || r.status === "accepted"),
  );
  const [, start] = useTransition();
  const move = (request: GuestRequest, status: RequestStatus) =>
    start(async () => {
      change({ id: request._id, status });
      const result = await updateRequest(request._id, status).catch(() => ({ success: false, message: "No connection. Try again." }));
      if (!result.success) toast.error(result.message ?? "Could not save. Try again.");
      else if (status === "done") toast.success(`Room ${request.roomNumber}: ${LABELS[request.category].toLowerCase()} done`);
    });

  if (!list.length)
    return <div className="rounded-xl border bg-card"><EmptyState icon={CircleCheckBig} title={done ? "No finished requests yet" : "Every guest is looked after"} text={done ? undefined : "New requests appear here on their own."} /></div>;

  return (
    <ul className="grid gap-2.5 md:grid-cols-2">
      {list.map((r) => {
        const Icon = REQUEST_ICONS[r.category];
        const waiting = r.status === "open";
        return (
          <li key={r._id} className={cn("flex flex-col rounded-xl border bg-card", waiting && "border-warning/45")}>
            <div className="flex flex-1 gap-3 p-3.5">
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground", waiting && "bg-warning/12 text-warning")}><Icon className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="leading-snug font-medium">{LABELS[r.category]}</p><p className="truncate text-sm text-muted-foreground">{r.guestName}</p></div>
                  <RoomPlate>{r.roomNumber}</RoomPlate>
                </div>
                {r.text && <p className="mt-1.5 text-sm break-words">{r.text}</p>}
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {r.status !== "open" && <StatusBadge status={r.status}>{LABELS[r.status]}</StatusBadge>}
                  {r.handler && <span className="flex items-center gap-1"><UserRound className="size-3.5" />{r.handler.name.split(" ")[0]}</span>}
                  {r.doneAt ? <span>finished {time(r.doneAt)}</span> : <Age at={r.createdAt} />}
                </p>
              </div>
            </div>
            {!done && (canUpdate || canCancel) && (
              <div className="flex gap-2 px-3.5 pb-3.5">
                {canCancel && <ConfirmButton action={() => updateRequest(r._id, "cancelled")} title="Cancel this request?" text={`${LABELS[r.category]} for room ${r.roomNumber}. The guest will see it as cancelled.`} label="Cancel" confirmLabel="Cancel request" variant="ghost" size="lg" className="h-12 text-muted-foreground" successMessage="Request cancelled" />}
                {canUpdate && (waiting ? <Button className="h-12 flex-1 text-base" onClick={() => move(r, "accepted")}><Hand />Accept</Button> : <Button className="h-12 flex-1 bg-ready text-base text-on-state hover:bg-ready/90" onClick={() => move(r, "done")}><Check />Done</Button>)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
