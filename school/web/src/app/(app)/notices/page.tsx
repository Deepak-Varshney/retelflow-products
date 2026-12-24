import type { Metadata } from "next";
import { Megaphone, Pin, Plus } from "lucide-react";
import { deleteNotice } from "@/actions/desk-notices";
import { getSetup, load } from "@/components/desk/one/data";
import { fromRefs, say } from "@/components/desk/one/fields";
import { NoticeForm, ReadNotice } from "@/components/desk/one/notice-controls";
import { ConfirmButton, EmptyState, PageHeader, Pager } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Notice } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notices" };

export default async function NoticesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("notices");
  const { page } = await searchParams;
  const create = can(me, "notices", "create");
  const [list, setup] = await Promise.all([load<Paged<Notice>>("/notices", { page }), create && can(me, "academics") ? getSetup() : null]);
  const sections = fromRefs(setup?.sections.filter((s) => s.status === "active") ?? []);
  const to = (n: Notice) => (n.audience === "sections" ? n.sections.map((s) => s.label).join(", ") : say(n.audience));

  return (
    <>
      <PageHeader title="Notices" description="Sent to phones and kept here.">{create && <NoticeForm sections={sections} trigger={<Button size="lg"><Plus />New notice</Button>} />}</PageHeader>
      {list.items.length ? (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {list.items.map((n) => (
            <li key={n._id} className="border-b border-(color:--rule) px-4 py-4 last:border-b-0 lg:px-5">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0 flex-1 basis-72">
                  <h2 className={cn("flex items-center gap-2 text-base", n.read ? "font-medium" : "font-semibold")}>{n.pinned && <Pin className="size-4 shrink-0 text-brand" aria-label="Kept on top" />}{n.title}</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">To {to(n)}. {n.createdBy}, {dateTime(n.createdAt)}</p>
                  {n.body.length > 280 ? (
                    <details className="group mt-2 max-w-3xl text-sm">
                      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"><span className="line-clamp-3 whitespace-pre-line group-open:hidden">{n.body}</span><span className="font-medium text-brand group-open:hidden">Read all</span></summary>
                      <p className="break-words whitespace-pre-line">{n.body}</p>
                    </details>
                  ) : <p className="mt-2 max-w-3xl text-sm break-words whitespace-pre-line">{n.body}</p>}
                </div>
                {n.reach && (
                  <dl className="flex gap-5 text-sm">
                    {[["Sent to", n.reach.recipients], ["Read", n.reach.read], ...(n.needsAck ? [["Confirmed", n.reach.acknowledged]] : [])].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-display text-lg font-semibold tabular-nums">{value}</dd></div>)}
                  </dl>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
                {n.audience !== "families" && n.audience !== "sections" && <ReadNotice notice={n} />}
                {can(me, "notices", "update") && <NoticeForm notice={n} sections={sections} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                {can(me, "notices", "delete") && <ConfirmButton action={deleteNotice.bind(null, n._id)} label="Delete" variant="destructive" size="sm" title="Delete this notice?" text={`"${n.title}" disappears for everyone who received it.`} successMessage="Notice deleted" />}
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="rounded-xl border bg-card"><EmptyState icon={Megaphone} title="No notices yet" text={create ? "Holidays, meetings and reminders reach families from here." : "Notices from the office show here."} /></div>}
      <Pager {...list} />
    </>
  );
}
