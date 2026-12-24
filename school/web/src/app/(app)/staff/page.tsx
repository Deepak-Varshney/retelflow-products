import type { Metadata } from "next";
import { Plus, Users } from "lucide-react";
import { load } from "@/components/desk/one/data";
import { CallButton, choices } from "@/components/desk/one/fields";
import { DAY_TONES } from "@/components/desk/one/tones";
import { StaffForm } from "@/components/desk/one/staff-form";
import { Avatar, DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { STAFF_KINDS, type StaffRow } from "@/lib/types";

export const metadata: Metadata = { title: "Staff" };



export default async function StaffPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("staff");
  const { q, kind, status, page } = await searchParams;
  const list = await load<Paged<StaffRow>>("/staff", { q, kind, status: status ?? "active", page, limit: 50 });
  const today = (s: StaffRow) => (s.status === "left" ? <StatusBadge status="left" /> : s.today ? <StatusBadge status={s.today} tone={DAY_TONES[s.today]} /> : <span className="text-muted-foreground">Not marked</span>);
  return (
    <>
      <PageHeader title="Staff" description={`${list.total} ${list.total === 1 ? "person" : "people"}`}>
        {can(me, "staff", "create") && <StaffForm today={todayIST()} trigger={<Button size="lg"><Plus />Add staff member</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Search name, phone or number" />
        <FilterSelect name="kind" label="All staff" options={choices(STAFF_KINDS)} />
        <FilterSelect name="status" label="Working now" options={[{ value: "left", label: "Left" }]} />
      </div>
      <DataList
        rows={list.items}
        href={(s) => `/staff/${s._id}`}
        empty={<EmptyState icon={Users} title="No staff found" text={q || kind ? "Clear the search or filter." : "Add teachers first. Classes and the timetable need them."} />}
        columns={[
          { key: "name", label: "Name", render: (s) => <span className="flex items-center gap-3"><Avatar name={s.name} className="size-8" /><span>{s.name}<span className="block text-xs font-normal text-muted-foreground tabular-nums">{s.staffNo}</span></span></span> },
          { key: "work", label: "Work", render: (s) => <span className="block">{s.designation || "-"}<span className="block text-xs text-muted-foreground">{s.department}</span></span> },
          { key: "contact", label: "Phone", render: (s) => <span className="tabular-nums">{s.phone}</span> },
          { key: "login", label: "Login", render: (s) => (s.hasLogin ? "Yes" : <span className="text-muted-foreground">No</span>) },
          { key: "today", label: "Today", render: today },
          { key: "call", label: "", align: "right", render: (s) => <CallButton phone={s.phone} name={s.name} /> },
        ]}
        card={(s) => (
          <div className="flex items-center gap-3">
            <Avatar name={s.name} />
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.name}</p><p className="truncate text-sm text-muted-foreground">{s.designation || s.staffNo}</p></div>
            <span className="text-sm">{today(s)}</span>
          </div>
        )}
      />
      <Pager {...list} />
    </>
  );
}
