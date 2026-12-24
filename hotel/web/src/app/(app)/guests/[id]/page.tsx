import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, ChevronLeft, Heart, SquarePen } from "lucide-react";
import { Avatar, Detail, EmptyState, Panel, StatusBadge } from "@/components/kit";
import { ContactButtons, RoomPlate } from "@/components/mobile/bits";
import { GuestForm } from "@/components/mobile/guests/guest-form";
import { IdentityPanel } from "@/components/mobile/guests/identity";
import { load } from "@/components/mobile/load";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, money, shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type GuestDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Guest" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("guests");
  const { id } = await params;
  const guest = await load<GuestDetail>(`/guests/${encodeURIComponent(id)}`);
  const openStay = can(me, "stays");

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/guests" className="press -ml-2 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground"><ChevronLeft className="size-4" />Guests</Link>
      <header className="mt-1 flex flex-wrap items-center gap-4">
        <Avatar name={guest.name} className="size-14 text-lg" />
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-2xl leading-tight font-semibold break-words">{guest.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {guest.tags.map((t) => <StatusBadge key={t} status={t} tone={t === "vip" ? "brand" : t === "watch" ? "warning" : "default"}>{LABELS[t]}</StatusBadge>)}
            <span>{[guest.city, guest.nationality !== "Indian" && guest.nationality].filter(Boolean).join(", ")}</span>
          </div>
        </div>
        <div className="flex gap-1.5">
          <ContactButtons phone={guest.phone} name={guest.name} />
          {can(me, "guests", "update") && <GuestForm guest={guest} trigger={<Button variant="outline" size="lg"><SquarePen />Edit</Button>} />}
        </div>
      </header>

      <dl className="mt-5 grid grid-cols-3 divide-x overflow-hidden rounded-xl border bg-card">
        {[["Stays", guest.stays], ["Nights", guest.nights], ["Spent", money(Math.round(guest.spentPaise / 100) * 100)]].map(([label, value]) => (
          <div key={label} className="min-w-0 px-3 py-3 sm:px-5"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 truncate text-lg font-semibold tabular-nums sm:text-xl">{value}</dd></div>
        ))}
      </dl>

      {(guest.preferences || guest.notes) && (
        <div className="mt-4 rounded-xl bg-brass-soft p-4 text-sm">
          {guest.preferences && <p className="flex gap-2.5"><Heart className="mt-0.5 size-4 shrink-0 text-brass-text" /><span className="whitespace-pre-line">{guest.preferences}</span></p>}
          {guest.notes && <p className="mt-2 whitespace-pre-line text-muted-foreground first:mt-0">{guest.notes}</p>}
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_19rem]">
        <Panel title="Stays" flush className="self-start">
          {guest.history.length ? (
            <ul className="divide-y border-t">
              {guest.history.map((s) => {
                const row = (
                  <span className="flex items-center gap-3 px-4 py-3 lg:px-5">
                    <RoomPlate>{s.roomNumber}</RoomPlate>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{shortDate(s.checkIn)} to {date(s.checkOut)}</span><span className="block truncate text-xs text-muted-foreground">{s.typeName}, {s.reservationNumber}</span></span>
                    <span className="grid justify-items-end gap-1"><span className="text-sm font-semibold tabular-nums">{money(s.totalPaise)}</span>{s.status !== "checked_out" && <StatusBadge status={s.status}>{LABELS[s.status]}</StatusBadge>}</span>
                  </span>
                );
                return <li key={s._id}>{openStay ? <Link href={`/stays/${s._id}`} className="block transition-colors hover:bg-muted/60 active:bg-muted">{row}</Link> : row}</li>;
              })}
            </ul>
          ) : (
            <EmptyState icon={BedDouble} title="No stays yet" />
          )}
        </Panel>
        <div className="grid content-start gap-4">
          <IdentityPanel guest={guest} canRead={can(me, "identity")} canSave={can(me, "identity", "create")} canErase={can(me, "identity", "delete")} />
          <Panel title="Contact and billing">
            <dl className="grid gap-3.5">
              <Detail label="Phone">{guest.phone}</Detail>
              <Detail label="Email">{guest.email}</Detail>
              <Detail label="Address">{[guest.address, guest.city, guest.stateName].filter(Boolean).join(", ")}</Detail>
              {(guest.company || guest.gstin) && <Detail label="Company">{[guest.company, guest.gstin && `GSTIN ${guest.gstin}`].filter(Boolean).join(", ")}</Detail>}
              <Detail label="Added">{date(guest.createdAt)}</Detail>
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
