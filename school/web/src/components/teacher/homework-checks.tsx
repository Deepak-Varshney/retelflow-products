"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Check, Minus, Trash2 } from "lucide-react";
import { deleteHomework, saveHomeworkStatuses } from "@/actions/teacher";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { readStore, useAutosave, useHydrated } from "@/components/mobile/client";
import { SaveNote } from "@/components/mobile/save-note";
import { TaskBar } from "@/components/mobile/task-bar";
import { Button } from "@/components/ui/button";
import type { HomeworkDetail, HomeworkState } from "@/lib/types";
import { cn } from "@/lib/utils";

type Row = { student: string; status: HomeworkState };

const TEXT: Record<HomeworkState, string> = { pending: "Not handed in", done: "Says it is done", checked: "Checked", incomplete: "Incomplete" };

export function DeleteHomework({ id }: { id: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label={<><Trash2 />Delete</>}
      confirmLabel="Delete"
      variant="destructive"
      title="Delete this homework?"
      text="Families stop seeing it and the check marks are lost."
      successMessage="Homework deleted"
      action={async () => {
        const result = await deleteHomework(id);
        if (result.success) router.replace("/teacher/homework");
        return result;
      }}
    />
  );
}

export function HomeworkChecks({ item }: { item: HomeworkDetail }) {
  const hydrated = useHydrated();
  const store = `homework:${item._id}`;
  return <Checks key={`${store}:${hydrated}`} item={item} store={store} kept={hydrated ? readStore<Record<string, Row>>(store) : null} />;
}

function Checks({ item, store, kept }: { item: HomeworkDetail; store: string; kept: Record<string, Row> | null }) {
  const [status, setStatus] = useState<Record<string, HomeworkState>>(() => Object.fromEntries(item.students.map((s) => [s._id, kept?.[s._id]?.status ?? s.status])));
  const save = useCallback((rows: Row[]) => saveHomeworkStatuses(item._id, rows), [item._id]);
  const { queue, flush, state, message } = useAutosave<Row>(save, { store, delay: 900 });

  const set = (student: string, next: HomeworkState) => {
    setStatus((now) => ({ ...now, [student]: next }));
    queue(student, { student, status: next });
  };
  const open = item.students.filter((s) => status[s._id] === "pending" || status[s._id] === "done");
  const checked = item.students.filter((s) => status[s._id] === "checked").length;
  const incomplete = item.students.filter((s) => status[s._id] === "incomplete").length;

  return (
    <div data-task>
      <p className="mb-2 px-1 text-sm text-muted-foreground">Tap once for checked, again for incomplete.</p>
      <ul className="overflow-hidden rounded-xl border bg-card select-none md:columns-2 md:gap-0 xl:columns-3">
        {item.students.map((s) => {
          const now = status[s._id];
          return (
            <li key={s._id} className="break-inside-avoid border-b border-rule">
              <button type="button" onClick={() => set(s._id, now === "checked" ? "incomplete" : "checked")} aria-label={`${s.rollNo ?? ""} ${s.name}, ${TEXT[now]}`} className="flex min-h-13 w-full cursor-pointer items-stretch text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted">
                <span className="flex w-12 shrink-0 items-center justify-end border-r border-margin pr-2 text-sm text-muted-foreground tabular-nums sm:w-14">{s.rollNo ?? "-"}</span>
                <span className="flex min-w-0 flex-1 items-center gap-3 py-1.5 pr-3 pl-3">
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug break-words">{s.name}</span>
                    <span className={cn("block text-xs text-muted-foreground", now === "done" && "text-info", now === "incomplete" && "text-warning")}>{TEXT[now]}</span>
                  </span>
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-md border border-input text-card", now === "checked" && "border-success bg-success", now === "incomplete" && "border-warning bg-warning")}>
                    {now === "checked" && <Check key="c" className="pop size-4" strokeWidth={3} />}
                    {now === "incomplete" && <Minus key="i" className="pop size-4" strokeWidth={3} />}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <TaskBar>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[1.05rem] leading-tight font-semibold tabular-nums">{checked} checked{incomplete > 0 && `, ${incomplete} incomplete`}</p>
          <SaveNote state={state} message={message} onRetry={flush} />
        </div>
        <Button size="lg" className="h-13 shrink-0 rounded-xl px-5 text-base" disabled={!open.length} onClick={() => open.forEach((s) => set(s._id, "checked"))}>{open.length ? "Mark rest checked" : "All checked"}</Button>
      </TaskBar>
    </div>
  );
}
