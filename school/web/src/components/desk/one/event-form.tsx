import { deleteEvent, saveEvent } from "@/actions/desk-notices";
import { ConfirmButton, FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_KINDS, type CalendarEvent } from "@/lib/types";
import { choices, SelectField, TextField } from "./fields";

export function EventForm({ event, day, trigger }: { event?: CalendarEvent; day: string; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={event ? "Edit calendar entry" : "Add to the calendar"} description="On a holiday no attendance is asked for." action={saveEvent.bind(null, event?._id ?? null)} submitLabel={event ? "Save" : "Add"} successMessage={event ? "Saved" : "Added to the calendar"}>
      <TextField label="Title" name="title" required maxLength={120} defaultValue={event?.title} />
      <SelectField label="Type" name="kind" options={choices(EVENT_KINDS)} defaultValue={event?.kind ?? "holiday"} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="First day" name="from" type="date" required defaultValue={event?.from ?? day} />
        <TextField label="Last day" name="to" type="date" defaultValue={event?.to ?? ""} hint="Leave empty for one day" />
      </div>
      <FormField label="Details" name="details"><Textarea id="details" name="details" rows={3} maxLength={1000} defaultValue={event?.details} /></FormField>
    </FormDialog>
  );
}

export function DeleteEvent({ event }: { event: CalendarEvent }) {
  return <ConfirmButton action={deleteEvent.bind(null, event._id)} label="Delete" variant="destructive" size="sm" title={`Delete "${event.title}"?`} text={event.kind === "holiday" ? "These become working days again." : undefined} successMessage="Deleted" />;
}
