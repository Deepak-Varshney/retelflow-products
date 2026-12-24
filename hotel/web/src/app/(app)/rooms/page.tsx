import type { Metadata } from "next";
import { Ban, BedDouble, Layers, Plus } from "lucide-react";
import { blockRoom, releaseRoom } from "@/actions/rooms";
import { ConfirmButton, EmptyState, FormDialog, FormField, PageHeader, Segmented, StatusBadge } from "@/components/kit";
import { RoomPlate } from "@/components/mobile/bits";
import { byFloor } from "@/components/mobile/helpers";
import { load } from "@/components/mobile/load";
import { AddRooms, RoomButton, RoomTypeForm } from "@/components/mobile/rooms/room-forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, money, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Room, RoomBlock, RoomType } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Rooms" };

export default async function RoomsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("rooms");
  const { tab = "rooms" } = await searchParams;
  const today = todayIST();
  const [types, rooms, blocks] = await Promise.all([
    load<RoomType[]>("/room-types"),
    load<Room[]>("/rooms"),
    tab === "blocks" ? load<RoomBlock[]>("/room-blocks", { from: today, to: addDays(today, 365) }) : [],
  ]);
  const add = can(me, "rooms", "create");
  const edit = can(me, "rooms", "update");
  const block = can(me, "maintenance", "update");
  const active = types.filter((t) => t.active);
  const open = rooms.filter((r) => r.active);

  return (
    <>
      <PageHeader title="Rooms" description={`${open.length} rooms of ${active.length} type${active.length === 1 ? "" : "s"}`}>
        {tab === "types" && add && <RoomTypeForm trigger={<Button size="lg"><Plus />Add type</Button>} />}
        {tab === "rooms" && add && active.length > 0 && <AddRooms types={active} trigger={<Button size="lg"><Plus />Add rooms</Button>} />}
        {tab === "blocks" && block && open.length > 0 && (
          <FormDialog trigger={<Button size="lg"><Ban />Block a room</Button>} title="Block a room" description="It cannot be booked on these nights." action={blockRoom} submitLabel="Block room" successMessage="Room blocked">
            <FormField label="Room" name="room">
              <NativeSelect id="room" name="room" required defaultValue="" className="w-full [&>select]:h-9">
                <NativeSelectOption value="">Choose a room</NativeSelectOption>
                {open.map((r) => <NativeSelectOption key={r._id} value={r._id}>{r.number}, {r.type.name}</NativeSelectOption>)}
              </NativeSelect>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="First night" name="from"><Input id="from" name="from" type="date" min={today} defaultValue={today} required className="h-9" /></FormField>
              <FormField label="Opens again on" name="to"><Input id="to" name="to" type="date" min={addDays(today, 1)} defaultValue={addDays(today, 1)} required className="h-9" /></FormField>
            </div>
            <FormField label="Reason" name="reason"><Input id="reason" name="reason" maxLength={200} placeholder="Painting" required className="h-9" /></FormField>
          </FormDialog>
        )}
      </PageHeader>
      <Segmented name="tab" options={[{ value: "rooms", label: "All rooms" }, { value: "types", label: "Room types" }, { value: "blocks", label: "Blocked" }]} className="mb-4" />

      {tab === "types" ? (
        types.length ? (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {types.map((t) => (
              <li key={t._id} className={cn("flex flex-col rounded-xl border bg-card p-4", !t.active && "opacity-65")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><h2 className="text-xl leading-tight font-semibold">{t.name}</h2><p className="text-sm text-muted-foreground">{t.roomCount} room{t.roomCount === 1 ? "" : "s"}, code {t.code}</p></div>
                  {t.active ? edit && <RoomTypeForm type={t} trigger={<Button variant="outline">Edit</Button>} /> : <span className="flex items-center gap-2"><StatusBadge status="inactive">Not in use</StatusBadge>{edit && <RoomTypeForm type={t} trigger={<Button variant="outline">Edit</Button>} />}</span>}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 border-y py-3 text-sm">
                  <div><dt className="text-muted-foreground">Weekday</dt><dd className="text-lg font-semibold tabular-nums">{money(t.basePaise)}</dd></div>
                  <div><dt className="text-muted-foreground">Weekend</dt><dd className="text-lg font-semibold tabular-nums">{money(t.weekendPaise)}</dd></div>
                </dl>
                <p className="mt-3 text-sm">{t.baseOccupancy} guests included, up to {t.maxOccupancy}</p>
                <p className="text-sm text-muted-foreground">Extra adult {money(t.extraAdultPaise)}, child {money(t.extraChildPaise)}. Tax is added.</p>
                {t.amenities.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{t.amenities.join(", ")}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border bg-card"><EmptyState icon={Layers} title="Start with a room type" text="For example Deluxe, with its price and how many guests it takes.">{add && <RoomTypeForm trigger={<Button size="lg"><Plus />Add type</Button>} />}</EmptyState></div>
        )
      ) : tab === "blocks" ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          {blocks.length ? (
            <ul className="divide-y">
              {blocks.map((b) => (
                <li key={b._id} className="flex flex-wrap items-center gap-3 p-4">
                  <RoomPlate>{b.room.number}</RoomPlate>
                  <div className="min-w-0 flex-1 basis-40"><p className="text-sm font-medium break-words">{b.reason}</p><p className="text-sm text-muted-foreground">{shortDate(b.from)}, opens {shortDate(b.to)}. By {b.createdBy.name}</p></div>
                  {b.status === "released" ? <StatusBadge status="released">Open again</StatusBadge> : block && <ConfirmButton action={releaseRoom.bind(null, b._id)} title={`Open room ${b.room.number}?`} text="It goes to housekeeping for cleaning, then it can be sold." label="Open the room" successMessage={`Room ${b.room.number} is open`} />}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Ban} title="No rooms are blocked" text="Every room can be sold." />
          )}
        </div>
      ) : rooms.length ? (
        <div className="grid gap-5">
          {byFloor(rooms).map((floor) => (
            <section key={floor.floor}>
              <h2 className="mb-2 text-lg font-semibold">{floor.label}</h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-x-1 gap-y-3 rounded-2xl border bg-card px-2 py-3.5 sm:grid-cols-[repeat(auto-fill,minmax(5.6rem,1fr))] sm:px-4">
                {floor.rooms.map((r) => <li key={r._id} className="grid justify-items-center"><RoomButton room={r} types={types} canEdit={edit} canRemove={can(me, "rooms", "delete")} /></li>)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={BedDouble} title="No rooms yet" text={active.length ? "Add a whole floor at once, like 101-108." : "Add a room type first. Then add the rooms."}>
            {add && (active.length ? <AddRooms types={active} trigger={<Button size="lg"><Plus />Add rooms</Button>} /> : <RoomTypeForm trigger={<Button size="lg"><Plus />Add type</Button>} />)}
          </EmptyState>
        </div>
      )}
    </>
  );
}
