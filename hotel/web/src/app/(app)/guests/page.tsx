import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { Avatar, DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { ContactButtons } from "@/components/mobile/bits";
import { GuestForm } from "@/components/mobile/guests/guest-form";
import { load } from "@/components/mobile/load";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { GUEST_TAGS, LABELS, type Guest, type GuestTag } from "@/lib/types";

export const metadata: Metadata = { title: "Guests" };

const Tags = ({ tags }: { tags: GuestTag[] }) => tags.map((t) => <StatusBadge key={t} status={t} tone={t === "vip" ? "brand" : t === "watch" ? "warning" : "default"}>{LABELS[t]}</StatusBadge>);
const visits = (g: Guest) => (g.stays ? `${g.stays} stay${g.stays === 1 ? "" : "s"}` : "No stays yet");

export default async function GuestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("guests");
  const params = await searchParams;
  const guests = await load<Paged<Guest>>("/guests", { search: params.search, tag: params.tag, page: params.page });
  const add = can(me, "guests", "create");
  const filtered = Boolean(params.search || params.tag);

  return (
    <>
      <PageHeader title="Guests" description={guests.total ? `${guests.total.toLocaleString("en-IN")} ${filtered ? "found" : "people have stayed or booked"}` : undefined}>
        {add && <GuestForm trigger={<Button size="lg"><Plus />Add guest</Button>} />}
      </PageHeader>
      <div className="mb-4 flex gap-2">
        <SearchInput placeholder="Name or phone" className="min-w-0 flex-1 sm:flex-none" />
        <FilterSelect name="tag" label="All tags" options={GUEST_TAGS.map((t) => ({ value: t, label: LABELS[t] }))} />
      </div>
      <DataList
        rows={guests.items}
        empty={<EmptyState icon={Users} title={filtered ? "Nobody matches" : "No guests yet"} text={filtered ? "Try part of the name or the last digits of the phone." : "Guests are added on their own when you take a booking."} />}
        columns={[
          { key: "name", label: "Guest", render: (g) => <Link href={`/guests/${g._id}`} className="flex items-center gap-3 font-medium hover:underline"><Avatar name={g.name} className="size-8" />{g.name}</Link> },
          { key: "tags", label: "Tags", render: (g) => <span className="flex gap-1.5"><Tags tags={g.tags} /></span> },
          { key: "phone", label: "Phone", render: (g) => <span className="tabular-nums">{g.phone || "-"}</span> },
          { key: "city", label: "From", render: (g) => g.city || (g.nationality !== "Indian" ? g.nationality : "-") },
          { key: "stays", label: "Stays", align: "right", render: (g) => g.stays },
          { key: "last", label: "Last stay", render: (g) => (g.lastStay ? date(g.lastStay) : "-") },
          { key: "contact", label: "", align: "right", render: (g) => <span className="flex justify-end"><ContactButtons phone={g.phone} name={g.name} /></span> },
        ]}
        card={(g) => (
          <div className="flex items-center gap-3">
            <Link href={`/guests/${g._id}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={g.name} className="size-11" />
              <span className="min-w-0">
                <span className="flex items-center gap-2"><span className="truncate font-medium">{g.name}</span><Tags tags={g.tags.slice(0, 1)} /></span>
                <span className="block truncate text-sm text-muted-foreground">{[visits(g), g.city].filter(Boolean).join(", ")}</span>
              </span>
            </Link>
            <ContactButtons phone={g.phone} name={g.name} />
          </div>
        )}
      />
      <Pager {...guests} />
    </>
  );
}
