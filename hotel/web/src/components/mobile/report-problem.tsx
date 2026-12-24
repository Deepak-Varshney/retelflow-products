"use client";

import { useState } from "react";
import { reportProblem } from "@/actions/maintenance";
import { FormDialog, FormField } from "@/components/kit";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LABELS, TICKET_CATEGORIES } from "@/lib/types";
import { RadioTiles } from "./bits";
import { TICKET_ICONS } from "./helpers";

type RoomChoice = { _id: string; number: string };

function Where({ rooms }: { rooms: RoomChoice[] }) {
  const [room, setRoom] = useState("");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {rooms.length > 0 && (
        <FormField label="Room" name="room">
          <NativeSelect id="room" name="room" value={room} onChange={(e) => setRoom(e.target.value)} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Not in a room</NativeSelectOption>
            {rooms.map((r) => <NativeSelectOption key={r._id} value={r._id}>{r.number}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
      )}
      {!room && <FormField label="Where is it?" name="area"><Input id="area" name="area" maxLength={80} placeholder="Lobby, terrace, kitchen" required className="h-9" /></FormField>}
    </div>
  );
}

/** Report, category, Send. With `room`, the place is already known. */
export function ReportProblem({ trigger, room, rooms = [] }: { trigger: React.ReactElement; room?: RoomChoice; rooms?: RoomChoice[] }) {
  return (
    <FormDialog trigger={trigger} title={room ? `Problem in room ${room.number}` : "Report a problem"} action={reportProblem} submitLabel="Send" successMessage="Problem reported">
      {room ? <input type="hidden" name="room" value={room._id} /> : <Where rooms={rooms} />}
      <RadioTiles name="category" label="What is wrong?" options={TICKET_CATEGORIES.map((value) => ({ value, label: LABELS[value], icon: TICKET_ICONS[value] }))} />
      <FormField label="Anything to add? (optional)" name="title"><Input id="title" name="title" maxLength={300} placeholder="AC is dripping on the bed" className="h-9" /></FormField>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <Checkbox name="urgent" className="size-5" />
        Urgent, a guest cannot use the room
      </label>
    </FormDialog>
  );
}
