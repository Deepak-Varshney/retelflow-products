import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { apiData } from "@/api/base";
import { Detail, Panel, StatusBadge } from "@/components/kit";
import { RoomPlate } from "@/components/mobile/bits";
import { load } from "@/components/mobile/load";
import { AssignTicket, BlockPanel, NoteForm, TicketSteps } from "@/components/mobile/maintenance/ticket-controls";
import { can } from "@/lib/can";
import { dateTime, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type Ref, type TicketDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Repair" };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("maintenance");
  const { id } = await params;
  const works = can(me, "maintenance", "update");
  const [ticket, staff] = await Promise.all([load<TicketDetail>(`/maintenance/${encodeURIComponent(id)}`), works ? apiData<Ref[]>("/maintenance/staff", []) : []]);
  const live = ticket.status !== "closed";
  // The server lets repair staff change only their own or unassigned tickets.
  const mine = works && (can(me, "reservations") || !ticket.assignee || ticket.assignee._id === me._id || ticket.reportedBy === me.name);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/maintenance" className="press -ml-2 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground"><ChevronLeft className="size-4" />Repairs</Link>
      <header className="mt-1 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold break-words">{ticket.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge status={ticket.status}>{LABELS[ticket.status]}</StatusBadge>
            {ticket.priority !== "normal" && <StatusBadge status={ticket.priority}>{LABELS[ticket.priority]}</StatusBadge>}
            <span className="tabular-nums">{ticket.number}</span>
          </div>
        </div>
        {ticket.room ? <RoomPlate className="h-12 min-w-16 text-2xl">{ticket.room.number}</RoomPlate> : <span className="shrink-0 text-sm text-muted-foreground">{ticket.area}</span>}
      </header>

      <div className="mt-5 grid gap-4 md:grid-cols-[1fr_18rem]">
        <div className="grid content-start gap-4">
          <Panel title="Details">
            {ticket.detail && <p className="mb-4 text-sm whitespace-pre-line">{ticket.detail}</p>}
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Kind">{LABELS[ticket.category]}</Detail>
              <Detail label="Reported by">{ticket.reportedBy || "Guest"}</Detail>
              <Detail label="Reported">{dateTime(ticket.createdAt)}</Detail>
              <Detail label="Repaired">{ticket.repairedAt ? dateTime(ticket.repairedAt) : "Not yet"}</Detail>
            </dl>
          </Panel>
          <Panel title="What has been done">
            {ticket.log.length ? (
              <ol className="grid gap-4 border-l-2 pl-4">
                {ticket.log.map((entry, i) => (
                  <li key={`${entry.at}-${i}`} className="relative">
                    <span className="absolute top-1.5 -left-[1.36rem] size-2.5 rounded-full border-2 border-card bg-brass" />
                    <p className="text-sm">{entry.text || (entry.status ? LABELS[entry.status] : "Updated")}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{entry.by || "Guest"}, {dateTime(entry.at)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No updates yet.</p>
            )}
            {mine && live && <NoteForm id={ticket._id} />}
          </Panel>
        </div>
        {(mine || ticket.block) && (
          <div className="grid content-start gap-4">
            {mine && live && <AssignTicket ticket={ticket} staff={staff} me={me._id} />}
            {ticket.room && <BlockPanel ticket={ticket} today={todayIST()} canBlock={mine && live} />}
          </div>
        )}
      </div>
      {mine && live && <TicketSteps ticket={ticket} canClose={can(me, "maintenance", "delete")} />}
      {works && !mine && live && <p className="mt-4 text-sm text-muted-foreground">{ticket.assignee?.name} is working on this. Ask the front desk if you should take it over.</p>}
    </div>
  );
}
