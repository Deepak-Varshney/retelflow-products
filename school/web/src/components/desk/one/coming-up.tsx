import { Panel } from "@/components/kit";
import { shortDate } from "@/lib/format";
import type { CalendarEvent } from "@/lib/types";
import { LinkButton, say } from "./fields";

export function ComingUp({ events, className }: { events: CalendarEvent[]; className?: string }) {
  return (
    <Panel title="Coming up" className={className} action={<LinkButton href="/calendar" variant="ghost" size="sm">Calendar</LinkButton>}>
      {events.length ? (
        <ul className="grid gap-3">
          {events.slice(0, 5).map((e) => (
            <li key={e._id} className="flex gap-3 text-sm">
              <span className="w-14 shrink-0 font-medium tabular-nums">{shortDate(e.from)}</span>
              <span className="min-w-0"><span className="block">{e.title}</span><span className="text-xs text-muted-foreground">{say(e.kind)}{e.to !== e.from && `, until ${shortDate(e.to)}`}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">Nothing on the calendar for the next few days.</p>}
    </Panel>
  );
}
