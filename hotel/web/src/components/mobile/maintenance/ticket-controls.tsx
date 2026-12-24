"use client";

import { useRef, useState, useTransition } from "react";
import { Check, CircleCheckBig, DoorClosed, DoorOpen, Hourglass, Play } from "lucide-react";
import { toast } from "sonner";
import { addTicketNote, blockTicketRoom, updateTicket, type TicketChange } from "@/actions/maintenance";
import { ActionButton, ConfirmButton, FormDialog, FormField, Panel, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addDays, shortDate } from "@/lib/format";
import { LABELS, TICKET_PRIORITIES, type Ref, type TicketDetail, type TicketPriority } from "@/lib/types";
import { StickyBar } from "../bits";

function useTicket(id: string) {
  const [pending, start] = useTransition();
  const save = (change: TicketChange, said: string, after?: () => void) =>
    start(async () => {
      const result = await updateTicket(id, change).catch(() => ({ success: false, message: "No connection. Try again." }));
      if (!result.success) return void toast.error(result.message ?? "Could not save. Try again.");
      toast.success(said);
      after?.();
    });
  return { pending, save };
}

/** The next step, always in thumb reach. */
export function TicketSteps({ ticket, canClose }: { ticket: TicketDetail; canClose: boolean }) {
  const { pending, save } = useTicket(ticket._id);
  const [asking, setAsking] = useState(false);
  const big = "h-14 flex-1 text-base";
  const repaired = (releaseBlock?: boolean) => save({ status: "repaired", releaseBlock }, "Marked repaired", () => setAsking(false));

  if (ticket.status === "repaired") {
    return (
      <StickyBar>
        <Button variant="outline" className={big} disabled={pending} onClick={() => save({ status: "in_progress" }, "Opened again")}>Not fixed</Button>
        {canClose && <Button className={big} disabled={pending} onClick={() => save({ status: "closed" }, "Closed")}><Check />Close</Button>}
      </StickyBar>
    );
  }
  return (
    <>
      <StickyBar>
        {ticket.status === "in_progress" ? (
          <Button variant="outline" className={big} disabled={pending} onClick={() => save({ status: "waiting" }, "Waiting for parts")}><Hourglass />Need parts</Button>
        ) : (
          <Button variant="outline" className={big} disabled={pending} onClick={() => save({ status: "in_progress" }, "Work started")}><Play />Start work</Button>
        )}
        <Button className={`${big} bg-ready text-on-state hover:bg-ready/90`} disabled={pending} onClick={() => (ticket.block ? setAsking(true) : repaired())}><CircleCheckBig />Repaired</Button>
      </StickyBar>
      <ResponsiveDialog open={asking} onOpenChange={setAsking} title={`Open room ${ticket.room?.number ?? ""} again?`} description="It is blocked for this repair. Once open, housekeeping cleans it and it can be sold.">
        <div className="grid gap-2 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <Button className="h-14 text-base" disabled={pending} onClick={() => repaired(true)}><DoorOpen />Repaired, open the room</Button>
          <Button variant="outline" className="h-14 text-base" disabled={pending} onClick={() => repaired(false)}><DoorClosed />Repaired, keep it blocked</Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}

export function AssignTicket({ ticket, staff, me }: { ticket: TicketDetail; staff: Ref[]; me: string }) {
  const { pending, save } = useTicket(ticket._id);
  const assignee = ticket.assignee;
  const people = assignee && !staff.some((s) => s._id === assignee._id) ? [assignee, ...staff] : staff;
  return (
    <Panel title="Who and how soon">
      <div className="grid gap-4">
        <FormField label="Working on it" name="assignee">
          <NativeSelect id="assignee" value={assignee?._id ?? ""} disabled={pending} onChange={(e) => save({ assignee: e.target.value || null }, "Saved")} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Nobody yet</NativeSelectOption>
            {people.map((s) => <NativeSelectOption key={s._id} value={s._id}>{s._id === me ? `${s.name} (you)` : s.name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormField label="Priority" name="priority">
          <NativeSelect id="priority" value={ticket.priority} disabled={pending} onChange={(e) => save({ priority: e.target.value as TicketPriority }, "Saved")} className="w-full [&>select]:h-9">
            {TICKET_PRIORITIES.map((p) => <NativeSelectOption key={p} value={p}>{LABELS[p]}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
      </div>
    </Panel>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      className="mt-5 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const result = await addTicketNote(id, data);
          if (result.success) form.current?.reset();
          else toast.error(result.message ?? "Could not save. Try again.");
        });
      }}
    >
      <Input name="note" aria-label="Add a note" placeholder="Add a note" maxLength={300} required className="h-9" />
      <Button type="submit" variant="outline" size="lg" disabled={pending}>Add</Button>
    </form>
  );
}

export function BlockPanel({ ticket, today, canBlock }: { ticket: TicketDetail; today: string; canBlock: boolean }) {
  const room = ticket.room;
  if (!room || (!ticket.block && !canBlock)) return null;
  return (
    <Panel title={ticket.block ? "Room is blocked" : "Block the room"}>
      {ticket.block ? (
        <>
          <p className="text-sm">From {shortDate(ticket.block.from)}, open again on {shortDate(ticket.block.to)}.</p>
          {canBlock && <ConfirmButton action={() => updateTicket(ticket._id, { releaseBlock: true })} title={`Open room ${room.number}?`} text="It goes to housekeeping for cleaning, then it can be sold." label="Open the room" className="mt-3 w-full" successMessage={`Room ${room.number} is open`} />}
        </>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">Nobody can book it while the repair is on.</p>
          <div className="grid gap-2">
            <ActionButton variant="outline" action={() => blockTicketRoom(ticket._id, room._id, ticket.title, today, addDays(today, 1))} successMessage={`Room ${room.number} is blocked for tonight`}><DoorClosed />Block for tonight</ActionButton>
            <FormDialog trigger={<Button variant="ghost">Choose dates</Button>} title={`Block room ${room.number}`} submitLabel="Block room" successMessage={`Room ${room.number} is blocked`} action={(form) => blockTicketRoom(ticket._id, room._id, String(form.get("reason") || ticket.title), String(form.get("from")), String(form.get("to")))}>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="First night" name="from"><Input id="from" name="from" type="date" min={today} defaultValue={today} required className="h-9" /></FormField>
                <FormField label="Opens again on" name="to"><Input id="to" name="to" type="date" min={addDays(today, 1)} defaultValue={addDays(today, 1)} required className="h-9" /></FormField>
              </div>
              <FormField label="Reason" name="reason"><Input id="reason" name="reason" defaultValue={ticket.title} maxLength={200} required className="h-9" /></FormField>
            </FormDialog>
          </div>
        </>
      )}
    </Panel>
  );
}
