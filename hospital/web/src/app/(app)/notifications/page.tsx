import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { readNotifications } from "@/actions/admin";
import { apiData } from "@/api/base";
import { ActionButton, EmptyState, PageHeader, Pager } from "@/components/kit";
import type { NotificationItem, Paged, Params } from "@/lib/base-types";
import { dateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const data = await apiData<Paged<NotificationItem>>("/notifications", { items: [], total: 0, page: 1, limit: 25 }, { page: (await searchParams).page });
  return (
    <div className="max-w-2xl">
      <PageHeader title="Notifications">{data.items.some((n) => !n.readAt) && <ActionButton action={readNotifications.bind(null, undefined)} variant="outline">Mark all read</ActionButton>}</PageHeader>
      <div className="overflow-hidden rounded-xl border bg-card">
        {!data.items.length && <EmptyState icon={Bell} title="You are up to date" />}
        <ul className="divide-y">
          {data.items.map((n) => {
            const body = (
              <div className="flex gap-3 px-4 py-3.5">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand")} />
                <div className="min-w-0"><p className={cn("text-sm", !n.readAt && "font-medium")}>{n.title}</p>{n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}<p className="mt-1 text-xs text-muted-foreground">{dateTime(n.createdAt)}</p></div>
              </div>
            );
            return <li key={n._id}>{n.href ? <Link href={n.href} className="block transition-colors hover:bg-muted/60">{body}</Link> : body}</li>;
          })}
        </ul>
      </div>
      <Pager {...data} />
    </div>
  );
}
