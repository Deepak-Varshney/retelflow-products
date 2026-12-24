"use client";

import { useState, useTransition } from "react";
import { Check, ChevronDown, Pin } from "lucide-react";
import { toast } from "sonner";
import { readNotice } from "@/actions/family";
import { Button } from "@/components/ui/button";
import { date } from "@/lib/format";
import type { Notice } from "@/lib/types";
import { cn } from "@/lib/utils";
import { attempt } from "./client";
import { plural } from "./say";

/** Notices that open in place. Opening one marks it read; some also ask for a reply. */
export function NoticeList({ notices, open }: { notices: Notice[]; open?: string }) {
  return <div className="max-w-3xl overflow-hidden rounded-xl border bg-card">{notices.map((n) => <NoticeItem key={n._id} notice={n} startOpen={n._id === open} />)}</div>;
}

function NoticeItem({ notice, startOpen }: { notice: Notice; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [read, setRead] = useState(notice.read);
  const [done, setDone] = useState(notice.acknowledged);
  const [pending, start] = useTransition();
  const waiting = notice.needsAck && !done;

  const toggle = () => {
    setOpen(!open);
    if (open || read) return;
    setRead(true);
    // A missed read mark is not worth an error. It is sent again next time.
    void attempt(() => readNotice(notice._id));
  };
  const acknowledge = () =>
    start(async () => {
      const result = await attempt(() => readNotice(notice._id, true));
      if (!result.success) return void toast.error(result.message ?? "Not sent. Try again.");
      setDone(true);
      setRead(true);
    });

  return (
    <article className="border-b border-rule last:border-b-0">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full bg-primary transition-opacity duration-200", read && "opacity-0")} />
        <span className="min-w-0 flex-1">
          <span className={cn("block leading-snug break-words", !read && "font-semibold")}>{notice.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-muted-foreground">
            {notice.pinned && <Pin className="size-3.5" aria-label="Pinned" />}
            {notice.createdBy}, {date(notice.createdAt)}
          </span>
        </span>
        {waiting && <span className="shrink-0 text-[0.8125rem] font-medium text-warning">Needs reply</span>}
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-250 ease-arrive", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="pr-4 pb-4 pl-9">
            <p className="text-[0.9375rem] leading-relaxed whitespace-pre-line break-words">{notice.body}</p>
            {notice.sections.length > 0 && <p className="mt-2 text-[0.8125rem] text-muted-foreground">For {notice.sections.map((s) => s.label).join(", ")}</p>}
            {notice.reach && <p className="mt-2 text-[0.8125rem] text-muted-foreground">Read by {notice.reach.read} of {plural(notice.reach.recipients, "person", "people")}{notice.needsAck && `, ${notice.reach.acknowledged} replied`}</p>}
            {notice.needsAck &&
              (done ? (
                <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-success"><Check className="pop size-4" />You have confirmed this</p>
              ) : (
                <Button size="lg" className="mt-3 w-full sm:w-auto sm:px-5" disabled={pending} onClick={acknowledge}>{pending ? "Sending" : "I have read this"}</Button>
              ))}
          </div>
        </div>
      </div>
    </article>
  );
}
