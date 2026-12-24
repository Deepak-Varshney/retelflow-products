"use client";

import Link from "next/link";
import { useState } from "react";
import { DoorOpen, LogIn } from "lucide-react";
import { RoomTag } from "@/components/hotel/room-tag";
import { ResponsiveDialog } from "@/components/kit";
import { shortDate } from "@/lib/format";
import { LABELS, type Day, type Room, type RoomCounts, type RoomState, type StayRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LinkButton } from "./bits";

const FILTERS: { key: keyof Omit<RoomCounts, "total">; label: string; dot: string; test: (s: RoomState) => boolean }[] = [
  { key: "ready", label: "Ready", dot: "bg-ready", test: (s) => s === "vacant_ready" },
  { key: "occupied", label: "Occupied", dot: "bg-occupied", test: (s) => s.startsWith("occupied") },
  { key: "dirty", label: "Dirty", dot: "bg-dirty", test: (s) => s.endsWith("dirty") },
  { key: "cleaning", label: "Cleaning", dot: "bg-cleaning", test: (s) => s.endsWith("cleaning") },
  { key: "blocked", label: "Blocked", dot: "bg-blocked", test: (s) => s === "blocked" },
];

/** Every room on its hook, floor by floor. An empty hook means the guest has the key. */
export function KeyRack({ rooms, counts, inHouse, arrivals, businessDate, canBook, canCheckIn, canSeeBoard }: { rooms: Room[]; counts: RoomCounts; inHouse: StayRow[]; arrivals: StayRow[]; businessDate: Day; canBook: boolean; canCheckIn: boolean; canSeeBoard: boolean }) {
  const [only, setOnly] = useState("");
  const [open, setOpen] = useState<Room | null>(null);
  const filter = FILTERS.find((f) => f.key === only);
  const floors = [...new Set(rooms.map((r) => r.floor))];
  const guestIn = new Map(inHouse.map((s) => [s.room._id, s]));
  const coming = new Map(arrivals.filter((s) => s.status === "booked").map((s) => [s.room._id, s]));
  const arrival = open && coming.get(open._id);

  return (
    <section className="rounded-xl border bg-card">
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b px-2 py-1.5 lg:px-3">
        <h2 className="mr-2 shrink-0 pl-2 text-[0.95rem] font-semibold">{counts.total} rooms</h2>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={only === f.key} onClick={() => setOnly(only === f.key ? "" : f.key)} className={cn("press flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm hover:bg-muted lg:h-8", only === f.key && "bg-secondary font-medium")}>
            <span className={cn("size-2.5 rounded-full", f.dot)} />{f.label}<span className="font-semibold tabular-nums">{counts[f.key]}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-x-8 px-3 pt-1 pb-4 lg:px-5">
        {floors.map((floor) => (
          <div key={floor} className="relative pt-3">
            <div className="flex items-end gap-3">
              <span className="w-11 shrink-0 pb-6 text-xs leading-tight text-muted-foreground">{floor ? <>Floor<span className="block text-sm font-semibold text-foreground">{floor}</span></> : "Rooms"}</span>
              <div className="flex min-w-0 flex-1 flex-wrap gap-x-2.5 gap-y-3 border-t-4 border-brass/45 pt-1.5">
                {rooms.filter((r) => r.floor === floor).map((room) => {
                  const stay = guestIn.get(room._id);
                  const dim = filter && !filter.test(room.state);
                  const look = cn("press relative cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50", dim && "opacity-20");
                  const tag = <RoomTag number={room.number} state={room.state} size="sm" />;
                  const due = coming.has(room._id) && <span title="Guest arriving today" className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-card bg-primary" />;
                  return stay ? (
                    <Link key={room._id} href={`/stays/${stay._id}`} prefetch={false} title={`${stay.guest.name}, leaves ${shortDate(stay.checkOut)}`} className={look}>{tag}{due}</Link>
                  ) : (
                    <button key={room._id} type="button" onClick={() => setOpen(room)} className={look}>{tag}{due}</button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>

      <ResponsiveDialog open={Boolean(open)} onOpenChange={(next) => !next && setOpen(null)} title={open ? `Room ${open.number}` : ""} description={open ? `${open.type.name}. ${LABELS[open.state]}.${open.note ? ` ${open.note}` : ""}` : ""}>
        {open && (
          <div className="grid gap-2 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {arrival && <p className="mb-1 text-sm">{arrival.guest.name} arrives today{arrival.eta && ` at ${arrival.eta}`}.</p>}
            {arrival && canCheckIn && <LinkButton href={`/stays/${arrival._id}/check-in`} size="lg" className="h-11"><LogIn />Check in {arrival.guest.name}</LinkButton>}
            {!arrival && canBook && open.state !== "blocked" && <LinkButton href={`/reservations/new?walkin=1&room=${open._id}&checkIn=${businessDate}`} size="lg" className="h-11"><DoorOpen />Walk-in to {open.number}</LinkButton>}
            {canSeeBoard && <LinkButton href="/housekeeping/board" variant="outline" size="lg" className="h-11">Open the room board</LinkButton>}
          </div>
        )}
      </ResponsiveDialog>
    </section>
  );
}
