import { addRooms, saveRoom, saveRoomType } from "@/actions/rooms";
import { RoomTag } from "@/components/hotel/room-tag";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Room, RoomType } from "@/lib/types";
import { cn } from "@/lib/utils";

const rupees = (paise?: number) => (paise === undefined ? "" : String(paise / 100));

function InUse({ active }: { active: boolean }) {
  return (
    <FormField label="In use" name="active">
      <NativeSelect id="active" name="active" defaultValue={active ? "yes" : "no"} className="w-full [&>select]:h-9">
        <NativeSelectOption value="yes">Yes</NativeSelectOption>
        <NativeSelectOption value="no">No, hide it</NativeSelectOption>
      </NativeSelect>
    </FormField>
  );
}

function TypeSelect({ types, value }: { types: RoomType[]; value?: string }) {
  return (
    <FormField label="Room type" name="type">
      <NativeSelect id="type" name="type" defaultValue={value ?? types[0]?._id} required className="w-full [&>select]:h-9">
        {types.map((t) => <NativeSelectOption key={t._id} value={t._id}>{t.name}</NativeSelectOption>)}
      </NativeSelect>
    </FormField>
  );
}

export function RoomTypeForm({ type, trigger }: { type?: RoomType; trigger: React.ReactElement }) {
  const price = (name: string, label: string, paise?: number) => <FormField label={label} name={name}><Input id={name} name={name} inputMode="decimal" defaultValue={rupees(paise)} placeholder="₹" required className="h-9" /></FormField>;
  const count = (name: string, label: string, value: number) => <FormField label={label} name={name}><Input id={name} name={name} type="number" inputMode="numeric" min={1} max={20} defaultValue={value} required className="h-9" /></FormField>;
  return (
    <FormDialog wide trigger={trigger} title={type ? type.name : "Add a room type"} description="Prices are for one night, before tax. A change applies to new bookings only." action={saveRoomType.bind(null, type?._id ?? null)} submitLabel={type ? "Save" : "Add type"}>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={type?.name} maxLength={60} placeholder="Deluxe" required className="h-9" /></FormField>
        <FormField label="Short code" name="code"><Input id="code" name="code" defaultValue={type?.code} maxLength={6} placeholder="DLX" autoCapitalize="characters" required className="h-9" /></FormField>
        {price("basePaise", "Weekday price", type?.basePaise)}
        {price("weekendPaise", "Weekend price", type?.weekendPaise)}
        {count("baseOccupancy", "Guests included", type?.baseOccupancy ?? 2)}
        {count("maxOccupancy", "Most guests", type?.maxOccupancy ?? 3)}
        {price("extraAdultPaise", "Extra adult", type?.extraAdultPaise)}
        {price("extraChildPaise", "Extra child", type?.extraChildPaise)}
        {type && <InUse active={type.active} />}
      </div>
      <FormField label="In the room" name="amenities" hint="Separate with commas"><Input id="amenities" name="amenities" defaultValue={type?.amenities.join(", ")} maxLength={300} placeholder="AC, geyser, balcony" className="h-9" /></FormField>
      <FormField label="Description" name="description"><Textarea id="description" name="description" defaultValue={type?.description} maxLength={400} /></FormField>
    </FormDialog>
  );
}

export function AddRooms({ types, trigger }: { types: RoomType[]; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title="Add rooms" action={addRooms} submitLabel="Add rooms" successMessage="Rooms added">
      <FormField label="Room numbers" name="numbers" hint="A range or a list: 101-108, 110"><Input id="numbers" name="numbers" autoComplete="off" maxLength={300} placeholder="101-108, 110" required className="h-9" /></FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Floor" name="floor"><Input id="floor" name="floor" maxLength={20} placeholder="1" required className="h-9" /></FormField>
        <TypeSelect types={types} />
      </div>
      <FormField label="Note (optional)" name="note"><Input id="note" name="note" maxLength={200} placeholder="Garden side" className="h-9" /></FormField>
    </FormDialog>
  );
}

export function RoomButton({ room, types, canEdit, canRemove }: { room: Room; types: RoomType[]; canEdit: boolean; canRemove: boolean }) {
  const face = (
    <>
      <RoomTag number={room.number} state={room.state} />
      <span className="mt-1.5 max-w-[4.4rem] truncate text-xs text-muted-foreground">{room.active ? room.type.name : "Not in use"}</span>
    </>
  );
  const look = cn("flex flex-col items-center rounded-xl p-0.5", !room.active && "opacity-50");
  if (!canEdit) return <span className={look}>{face}</span>;
  return (
    <FormDialog trigger={<button type="button" className={cn("press cursor-pointer", look)}>{face}</button>} title={`Room ${room.number}`} action={saveRoom.bind(null, room._id)}>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Number" name="number"><Input id="number" name="number" defaultValue={room.number} maxLength={12} required className="h-9" /></FormField>
        <FormField label="Floor" name="floor"><Input id="floor" name="floor" defaultValue={room.floor} maxLength={20} className="h-9" /></FormField>
        <TypeSelect types={types.filter((t) => t.active || t._id === room.type._id)} value={room.type._id} />
        {canRemove && <InUse active={room.active} />}
      </div>
      <FormField label="Note for staff" name="note"><Input id="note" name="note" defaultValue={room.note} maxLength={200} className="h-9" /></FormField>
    </FormDialog>
  );
}
