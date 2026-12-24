import type { Metadata } from "next";
import { BookOpen, Plus } from "lucide-react";
import { apiData } from "@/api/base";
import { LinkButton } from "@/components/desk/one/bits";
import { plural } from "@/components/desk/one/util";
import { DataList, DateFilter, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { money, shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, RESERVATION_STATUSES, SOURCES, type ReservationRow } from "@/lib/types";

export const metadata: Metadata = { title: "Bookings" };

const options = (list: readonly string[]) => list.map((value) => ({ value, label: LABELS[value] }));

function Balance({ row }: { row: ReservationRow }) {
  if (!row.balancePaise) return <span className="text-success">Paid</span>;
  return row.balancePaise > 0 ? <span className="font-semibold text-primary">{money(row.balancePaise)}</span> : <span className="text-success">{money(-row.balancePaise)} to return</span>;
}

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("reservations");
  const { search, status, source, from, to, page } = await searchParams;
  const list = await apiData<Paged<ReservationRow>>("/reservations", { items: [], total: 0, page: 1, limit: 25 }, { search, status, source, from, to, page });
  const filtered = Boolean(search || status || source || from || to);
  const canBook = can(me, "reservations", "create");

  return (
    <>
      <PageHeader title="Bookings" description={list.total ? `${list.total.toLocaleString("en-IN")} ${filtered ? "match" : "in all"}` : undefined}>
        {canBook && <LinkButton href="/reservations/new"><Plus />New booking</LinkButton>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Guest, phone or booking number" className="sm:w-72" />
        <FilterSelect name="status" label="Any status" options={options(RESERVATION_STATUSES)} />
        <FilterSelect name="source" label="Any source" options={options(SOURCES)} />
        <span className="flex items-center gap-2 text-sm text-muted-foreground"><DateFilter name="from" label="Staying from" />to<DateFilter name="to" label="Staying until" /></span>
      </div>
      <DataList
        rows={list.items}
        href={(r) => `/reservations/${r._id}`}
        empty={<EmptyState icon={BookOpen} title={filtered ? "No booking matches" : "No bookings yet"} text={filtered ? "Try a shorter search or clear the filters." : "The first one takes about a minute."}>{!filtered && canBook && <LinkButton href="/reservations/new">New booking</LinkButton>}</EmptyState>}
        columns={[
          { key: "guest", label: "Guest", render: (r) => <><span className="block">{r.guest.name}</span><span className="text-xs font-normal text-muted-foreground">{[r.number, r.groupName].filter(Boolean).join(", ")}</span></> },
          { key: "dates", label: "Stay", render: (r) => <span className="tabular-nums">{shortDate(r.checkIn)} to {shortDate(r.checkOut)}</span> },
          { key: "rooms", label: "Rooms", render: (r) => <span title={r.roomNumbers.join(", ")}>{r.roomNumbers.slice(0, 3).join(", ")}{r.roomNumbers.length > 3 && ` and ${r.roomNumbers.length - 3} more`}</span> },
          { key: "source", label: "Source", render: (r) => <>{LABELS[r.source]}{r.sourceRef && <span className="block text-xs text-muted-foreground">{r.sourceRef}</span>}</> },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status}>{LABELS[r.status]}</StatusBadge> },
          { key: "total", label: "Total", align: "right", render: (r) => money(r.totalPaise) },
          { key: "due", label: "Due", align: "right", render: (r) => <Balance row={r} /> },
        ]}
        card={(r) => (
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.guest.name}</p>
              <p className="truncate text-sm text-muted-foreground">{shortDate(r.checkIn)} to {shortDate(r.checkOut)}, {r.rooms === 1 ? `room ${r.roomNumbers[0] ?? ""}` : plural(r.rooms, "room")}</p>
              <p className="truncate text-xs text-muted-foreground">{[r.number, LABELS[r.source], r.groupName].filter(Boolean).join(", ")}</p>
            </div>
            <div className="grid shrink-0 justify-items-end gap-1.5 text-sm tabular-nums"><StatusBadge status={r.status}>{LABELS[r.status]}</StatusBadge><Balance row={r} /></div>
          </div>
        )}
      />
      <Pager {...list} />
    </>
  );
}
