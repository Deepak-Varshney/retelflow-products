"use client";

import { useOptimistic, useTransition } from "react";
import { Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { setHomeworkDone } from "@/actions/family";
import { attempt } from "@/components/mobile/client";
import { dueText } from "@/components/mobile/say";
import { shortDate } from "@/lib/format";
import type { HomeworkItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/** `ruled` puts due dates in the margin. Leave it off where the screen already has a margin. */
export function HomeworkList({ items, student, today, ruled }: { items: HomeworkItem[]; student: string; today: string; ruled?: boolean }) {
  return <ul className={cn(ruled && "max-w-3xl overflow-hidden rounded-xl border bg-card")}>{items.map((item) => <Item key={item._id} item={item} student={student} today={today} ruled={ruled} />)}</ul>;
}

function Item({ item, student, today, ruled }: { item: HomeworkItem; student: string; today: string; ruled?: boolean }) {
  const saved = item.mine?.status ?? "pending";
  const [, start] = useTransition();
  const [status, show] = useOptimistic(saved);
  const checked = status === "checked";
  const done = status === "done" || checked;
  const late = !done && item.dueOn < today;

  const toggle = () =>
    start(async () => {
      show(done ? "pending" : "done");
      const result = await attempt(() => setHomeworkDone(item._id, student, !done));
      if (!result.success) toast.error(result.message ?? "Not saved. Try again.");
    });

  return (
    <li className="flex border-b border-rule last:border-b-0">
      {ruled && <span className={cn("flex w-14 shrink-0 justify-end border-r border-margin pt-4 pr-2 text-right text-[0.8125rem] leading-tight text-muted-foreground tabular-nums sm:w-16", late && "font-medium text-destructive")}>{shortDate(item.dueOn)}</span>}
      <div className={cn("min-w-0 flex-1 py-3 pl-4", ruled && "pl-3.5")}>
        <p className={cn("leading-snug font-medium break-words transition-colors duration-200", done && "text-muted-foreground")}>{item.title}</p>
        <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
          {item.subject.name}. <span className={late ? "font-medium text-destructive" : undefined}>{dueText(item.dueOn, today)}</span>
        </p>
        {status === "incomplete" && <p className="mt-0.5 text-[0.8125rem] font-medium text-warning">The teacher marked this incomplete</p>}
        {checked && <p className="mt-0.5 text-[0.8125rem] font-medium text-success">Checked by the teacher</p>}
        {item.mine?.remark && <p className="mt-0.5 text-[0.8125rem] break-words">{item.mine.remark}</p>}
        {ruled && item.details && <p className="mt-1.5 text-sm whitespace-pre-line break-words">{item.details}</p>}
        {ruled && /^https?:\/\//i.test(item.link) && <a href={item.link} target="_blank" rel="noopener noreferrer" className="press mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"><ExternalLink className="size-4" />Open link</a>}
      </div>
      <button type="button" role="checkbox" aria-checked={done} disabled={checked} aria-label={`${item.title}, ${done ? "done" : "not done"}`} onClick={toggle} className="press grid w-14 shrink-0 cursor-pointer place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default">
        <span className={cn("grid size-7 place-items-center rounded-lg border-2 border-input text-card transition-colors duration-150", done && "border-primary bg-primary", checked && "border-success bg-success")}>{done && <Check className="pop size-4" strokeWidth={3} />}</span>
      </button>
    </li>
  );
}
