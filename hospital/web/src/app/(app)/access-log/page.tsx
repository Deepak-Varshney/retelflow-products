import type { Metadata } from "next";
import Link from "next/link";
import { Eye, X } from "lucide-react";
import { apiData } from "@/api/base";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, Segmented } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import type { Paged, Params, User } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AccessEntry, AccessView } from "@/lib/types";

export const metadata: Metadata = { title: "Who opened charts" };

const VIEW: Record<AccessView, string> = { chart: "Full chart", consultation: "Consultation", admission: "Bedside chart", lab: "Lab results", discharge: "Discharge summary", print: "Printed record" };

export default async function AccessLogPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("access-log");
  const params = await searchParams;
  const range = readRange(params, 7);
  const all = params.show === "all";
  const [entries, users] = await Promise.all([
    load<Paged<AccessEntry>>("/access-log", { from: range.from, to: range.to, patient: params.patient, user: params.user, withReason: all ? undefined : true, page: params.page }),
    can(me, "users") ? apiData<Paged<User>>("/users", { items: [], total: 0, page: 1, limit: 100 }, { limit: 100 }) : null,
  ]);
  const href = (patient?: string) => {
    const next = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v && k !== "page" && k !== "patient" ? [[k, v]] : [])));
    if (patient) next.set("patient", patient);
    return next.size ? `/access-log?${next}` : "/access-log";
  };
  const patient = (e: AccessEntry) => <Link href={href(e.patient._id)} title="Show everyone who opened this patient" className="font-medium hover:underline">{e.patient.name}</Link>;
  const reason = (e: AccessEntry) => (e.reason ? <span className="font-medium">{e.reason}</span> : <span className="text-muted-foreground">In their own list</span>);
  const chosen = params.patient && entries.items[0]?.patient;
  return (
    <>
      <PageHeader title="Who opened charts" description="Every time a clinical record is opened, it is written here. Nobody can edit or remove it." />
      <Segmented name="show" options={[{ value: "reason", label: "Opened with a reason" }, { value: "all", label: "Everything" }]} className="mb-3" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {users && <FilterSelect name="user" label="All staff" options={users.items.map((u) => ({ value: u._id, label: u.name }))} />}
        <RangeFilter {...range} />
        {params.patient && <Link href={href()} className="press inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-foreground lg:min-h-9">{chosen ? `${chosen.name}, ${chosen.uhid}` : "One patient"}<X className="size-4" /><span className="sr-only">Show all patients</span></Link>}
      </div>
      <DataList
        rows={entries.items}
        empty={<EmptyState icon={Eye} title={all ? "No chart was opened in these dates" : "Nobody opened a chart outside their own list"} text={all ? undefined : "When a doctor or nurse opens someone else's patient, they give a reason and it shows here."} />}
        columns={[
          { key: "when", label: "When", render: (e) => dateTime(e.at) },
          { key: "who", label: "Opened by", render: (e) => <>{e.user.name}<span className="block text-xs text-muted-foreground">{e.roleName}</span></> },
          { key: "patient", label: "Patient", render: (e) => <>{patient(e)}<span className="block text-xs text-muted-foreground">{e.patient.uhid}</span></> },
          { key: "view", label: "What", render: (e) => VIEW[e.view] },
          { key: "reason", label: "Reason", className: "max-w-md whitespace-normal", render: reason },
        ]}
        card={(e) => <div className="text-sm"><div className="flex items-start justify-between gap-3"><span><span className="font-medium">{e.user.name}</span>, {e.roleName}</span><span className="shrink-0 text-xs text-muted-foreground">{dateTime(e.at)}</span></div><p className="mt-0.5">{VIEW[e.view]} of {patient(e)}, {e.patient.uhid}</p><p className="mt-1">{reason(e)}</p></div>}
      />
      <Pager {...entries} />
    </>
  );
}
