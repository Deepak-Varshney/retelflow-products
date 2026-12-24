"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { RoomTag } from "@/components/hotel/room-tag";
import { EmptyState, StatusBadge } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { money, shortDate } from "@/lib/format";
import { LABELS, type StayRow } from "@/lib/types";
import { LinkButton } from "./bits";
import { nights, people, plural } from "./util";

function StayLine({ stay, line, children }: { stay: StayRow; line: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2 lg:px-4">
      <RoomTag number={stay.room.number} state={stay.room.state} out={stay.status === "in_house"} size="sm" className="text-[0.56rem]" />
      <Link href={`/stays/${stay._id}`} className="min-w-0 flex-1 py-1 hover:underline">
        <span className="flex items-center gap-1.5 text-sm font-medium"><span className="truncate">{stay.guest.name}</span>{stay.guest.tags.includes("vip") && <span className="shrink-0 rounded bg-brass-soft px-1.5 text-[0.68rem] font-semibold text-brass-text">VIP</span>}</span>
        <span className="block truncate text-xs text-muted-foreground">{line}</span>
      </Link>
      {children}
    </li>
  );
}

const Due = ({ paise }: { paise: number }) => paise !== 0 && <span className={`shrink-0 text-right text-xs font-semibold tabular-nums ${paise > 0 ? "text-primary" : "text-success"}`}>{money(Math.abs(paise))}<span className="block font-normal">{paise > 0 ? "due" : "to return"}</span></span>;

export function ArrivalList({ stays, canCheckIn }: { stays: StayRow[]; canCheckIn: boolean }) {
  if (!stays.length) return <EmptyState title="No arrivals today" text="Everyone booked for today is in." />;
  return (
    <ul className="divide-y">
      {stays.map((s) => (
        <StayLine key={s._id} stay={s} line={[s.eta && `about ${s.eta}`, nights(s.nights), people(s), s.groupName].filter(Boolean).join(", ")}>
          {s.status === "booked" && s.room.state !== "vacant_ready" && <StatusBadge status={s.room.state} className="hidden sm:inline-flex">{LABELS[s.room.state]}</StatusBadge>}
          {s.status !== "booked" ? <StatusBadge status={s.status}>{LABELS[s.status]}</StatusBadge> : canCheckIn && <LinkButton href={`/stays/${s._id}/check-in`}>Check in</LinkButton>}
        </StayLine>
      ))}
    </ul>
  );
}

export function DepartureList({ stays, canCheckOut }: { stays: StayRow[]; canCheckOut: boolean }) {
  if (!stays.length) return <EmptyState title="No departures left" text="Nobody else is due to leave today." />;
  return (
    <ul className="divide-y">
      {stays.map((s) => (
        <StayLine key={s._id} stay={s} line={[s.reservationNumber, s.groupName, `came ${shortDate(s.checkIn)}`].filter(Boolean).join(", ")}>
          {s.status === "in_house" && <Due paise={s.balancePaise} />}
          {s.status !== "in_house" ? <StatusBadge status={s.status}>{LABELS[s.status]}</StatusBadge> : canCheckOut && <LinkButton href={`/stays/${s._id}/check-out`} variant="outline">Check out</LinkButton>}
        </StayLine>
      ))}
    </ul>
  );
}

export function InHouseSearch({ stays }: { stays: StayRow[] }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const digits = term.replace(/\D/g, "");
  const found = term ? stays.filter((s) => [s.guest.name, s.room.number, s.groupName, s.reservationNumber].some((v) => v.toLowerCase().includes(term)) || (digits.length > 3 && s.guest.phone.includes(digits))) : stays;
  return (
    <>
      <div className="relative mx-3 mb-2 lg:mx-4">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search guests in house" placeholder="Name, room or phone" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 pl-9" />
      </div>
      <ul className="max-h-96 divide-y overflow-y-auto border-t">
        {found.map((s) => <StayLine key={s._id} stay={s} line={`leaves ${shortDate(s.checkOut)}, ${plural(s.adults + s.children, "guest")}`}><Due paise={s.balancePaise} /></StayLine>)}
        {!found.length && <li className="px-4 py-8 text-center text-sm text-muted-foreground">{term ? "No guest in house matches." : "Nobody is staying right now."}</li>}
      </ul>
    </>
  );
}
