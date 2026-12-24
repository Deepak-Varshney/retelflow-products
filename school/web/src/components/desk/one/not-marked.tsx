import { ArrowRight } from "lucide-react";
import type { SectionDayAttendance } from "@/lib/types";
import { CallButton, LinkButton } from "./fields";

/** Sections still without attendance, each with the person to call and the sheet itself. */
export function NotMarkedList({ sections, date, phones, max = 8 }: { sections: SectionDayAttendance[]; date: string; phones: Map<string, string>; max?: number }) {
  return (
    <>
      <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
        {sections.slice(0, max).map((s) => (
          <li key={s.section._id} className="flex min-h-12 items-center gap-2 border-t border-(color:--rule) py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{s.section.label}{s.expected > 1 && <span className="ml-2 font-normal text-muted-foreground tabular-nums">{s.taken} of {s.expected} periods</span>}</p>
              <p className="truncate text-xs text-muted-foreground">{s.classTeacher?.name ?? "No class teacher set"}</p>
            </div>
            {s.classTeacher && <CallButton phone={phones.get(s.classTeacher._id) ?? ""} name={s.classTeacher.name} />}
            <LinkButton href={`/attendance/${s.section._id}?date=${date}`} variant="ghost" size="icon" aria-label={`Open the sheet for ${s.section.label}`}><ArrowRight /></LinkButton>
          </li>
        ))}
      </ul>
      {sections.length > max && <p className="pt-2 text-sm text-muted-foreground">And {sections.length - max} more.</p>}
    </>
  );
}
