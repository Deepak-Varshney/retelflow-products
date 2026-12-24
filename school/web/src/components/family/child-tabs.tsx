import { LinkTabs } from "@/components/mobile/slide-tabs";
import type { StudentRef } from "@/lib/types";
import { CHILD_COOKIE } from "./child";

/** Switches between brothers and sisters. Draws nothing for an only child. */
export function ChildTabs({ students, selected, path }: { students: StudentRef[]; selected: string; path: string }) {
  if (students.length < 2) return null;
  const firsts = students.map((c) => c.name.split(" ")[0]);
  return (
    <LinkTabs
      label="Child"
      cookie={CHILD_COOKIE}
      value={selected}
      className="mb-4 max-w-xl"
      options={students.map((c, i) => ({
        value: c._id,
        href: `${path}?student=${c._id}`,
        aria: `${c.name}, ${c.section?.label ?? ""}`,
        label: (
          <>
            <span className="max-w-full truncate">{firsts.filter((f) => f === firsts[i]).length > 1 ? c.name : firsts[i]}</span>
            <span className="max-w-full truncate text-xs font-normal text-muted-foreground">{c.section?.label}</span>
          </>
        ),
      }))}
    />
  );
}
