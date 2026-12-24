import type { Metadata } from "next";
import { History } from "lucide-react";
import { apiData } from "@/api/base";
import { DataList, DateFilter, EmptyState, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import type { Activity, LoginEntry, OutgoingMessage, Paged, Params } from "@/lib/base-types";
import { dateTime, label } from "@/lib/format";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Activity" };

const none = <EmptyState icon={History} title="Nothing here yet" />;
const empty = { items: [], total: 0, page: 1, limit: 25 };

async function Changes({ params }: { params: Params }) {
  const data = await apiData<Paged<Activity>>("/activity", empty, params);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2"><SearchInput placeholder="Search person or change" /><DateFilter /></div>
      <DataList
        rows={data.items}
        empty={none}
        columns={[
          { key: "what", label: "Change", render: (a) => a.summary, className: "whitespace-normal" },
          { key: "who", label: "By", render: (a) => <>{a.userName}<span className="block text-xs text-muted-foreground">{a.roleName}</span></> },
          { key: "type", label: "Type", render: (a) => label(a.entity) },
          { key: "when", label: "When", render: (a) => dateTime(a.createdAt) },
        ]}
        card={(a) => <><p className="text-sm">{a.summary}</p><p className="mt-1 text-xs text-muted-foreground">{a.userName}, {dateTime(a.createdAt)}</p></>}
      />
      <Pager {...data} />
    </>
  );
}

async function Logins({ params }: { params: Params }) {
  const data = await apiData<Paged<LoginEntry>>("/login-history", empty, { page: params.page });
  const outcome = (l: LoginEntry) => <StatusBadge status="login" tone={l.success ? "success" : "danger"}>{l.success ? "Signed in" : (l.reason ?? "Failed")}</StatusBadge>;
  return (
    <>
      <DataList
        rows={data.items}
        empty={none}
        columns={[
          { key: "who", label: "Login", render: (l) => <>{l.user?.name ?? "Unknown"}<span className="block text-xs text-muted-foreground">{l.identifier}</span></> },
          { key: "result", label: "Result", render: outcome },
          { key: "ip", label: "IP address", render: (l) => l.ip ?? "-" },
          { key: "when", label: "When", render: (l) => dateTime(l.createdAt) },
        ]}
        card={(l) => <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{l.user?.name ?? l.identifier}</p><p className="text-xs text-muted-foreground">{dateTime(l.createdAt)}</p></div>{outcome(l)}</div>}
      />
      <Pager {...data} />
    </>
  );
}

async function Messages({ params }: { params: Params }) {
  const data = await apiData<Paged<OutgoingMessage>>("/messages", empty, { page: params.page });
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">Recorded means the message was saved but not sent, because no provider is connected for that channel.</p>
      <DataList
        rows={data.items}
        empty={none}
        columns={[
          { key: "to", label: "To", render: (m) => <>{m.to}<span className="block text-xs text-muted-foreground">{label(m.channel)}</span></> },
          { key: "body", label: "Message", render: (m) => <span className="line-clamp-2 max-w-lg whitespace-normal">{m.body}</span> },
          { key: "status", label: "Status", render: (m) => <StatusBadge status={m.status} /> },
          { key: "when", label: "When", render: (m) => dateTime(m.createdAt) },
        ]}
        card={(m) => <><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{m.to}</span><StatusBadge status={m.status} /></div><p className="mt-1 text-sm">{m.body}</p><p className="mt-1 text-xs text-muted-foreground">{dateTime(m.createdAt)}</p></>}
      />
      <Pager {...data} />
    </>
  );
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("activity");
  const params = await searchParams;
  return (
    <>
      <PageHeader title="Activity" description="Who changed what, who signed in, and the messages the system prepared." />
      <Segmented name="tab" options={[{ value: "changes", label: "Changes" }, { value: "logins", label: "Sign-ins" }, { value: "messages", label: "Messages" }]} className="mb-4" />
      {params.tab === "logins" ? <Logins params={params} /> : params.tab === "messages" ? <Messages params={params} /> : <Changes params={{ search: params.search, date: params.date, page: params.page }} />}
    </>
  );
}
