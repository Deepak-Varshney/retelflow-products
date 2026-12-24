import { Phone } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import type { Tone } from "@/components/kit/layout";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { LABELS, type StudentRef } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Option = { value: string; label: string };

/** A stored key as words, e.g. "half_yearly" to "Half-yearly". */
export const say = (value: string) => LABELS[value] ?? label(value);
export const options = (list: readonly string[]): Option[] => list.map((value) => ({ value, label: say(value) }));

export function Status({ value, tone, children }: { value: string; tone?: Tone; children?: React.ReactNode }) {
  return <StatusBadge status={value} tone={tone}>{children ?? say(value)}</StatusBadge>;
}

export const placeOf = (s: StudentRef) => [s.section?.label, s.rollNo !== null && `Roll ${s.rollNo}`].filter(Boolean).join(", ");

export function StudentLine({ student }: { student: StudentRef }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate font-medium">{student.name}</span>
      <span className="block truncate text-xs font-normal text-muted-foreground">{[placeOf(student), student.admissionNo].filter(Boolean).join(", ")}</span>
    </span>
  );
}

export function PhoneLink({ phone }: { phone: string }) {
  return <a href={`tel:${phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-primary tabular-nums hover:underline lg:min-h-0"><Phone className="size-3.5" />{phone}</a>;
}

/** A full width select for forms. */
export function Choice({ name, options: list, placeholder, className, ...props }: { name: string; options: Option[]; placeholder?: string } & Omit<React.ComponentProps<typeof NativeSelect>, "size">) {
  return (
    <NativeSelect id={name} name={name} className={cn("w-full [&>select]:h-9", className)} {...props}>
      {placeholder !== undefined && <NativeSelectOption value="">{placeholder}</NativeSelectOption>}
      {list.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
    </NativeSelect>
  );
}

/** Pick several from a short list. Each choice is submitted under `name`. */
export function Chips({ name, options: list, chosen = [] }: { name: string; options: Option[]; chosen?: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((o) => (
        <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors has-data-checked:border-primary has-data-checked:bg-primary/8 lg:min-h-9">
          <Checkbox name={name} value={o.value} defaultChecked={chosen.includes(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function CheckLine({ name, children, hint, defaultChecked }: { name: string; children: React.ReactNode; hint?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm lg:min-h-0">
      <Checkbox name={name} value="on" defaultChecked={defaultChecked} className="mt-0.5" />
      <span>{children}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  );
}

/** The exercise-book page: a time or date left of the red margin line, the entry on the ruled line. */
export function MarginList({ rows }: { rows: { key: string; left: React.ReactNode; body: React.ReactNode; right?: React.ReactNode }[] }) {
  return (
    <ul className="relative before:absolute before:inset-y-0 before:left-[4.75rem] before:w-px before:bg-[var(--margin)]">
      {rows.map((r) => (
        <li key={r.key} className="flex min-h-13 items-center border-b border-[var(--rule)] last:border-b-0">
          <span className="w-[4.75rem] shrink-0 pl-3 text-xs text-muted-foreground tabular-nums lg:pl-4">{r.left}</span>
          <div className="min-w-0 flex-1 py-2 pl-3">{r.body}</div>
          {r.right && <div className="shrink-0 pr-3 pl-2 lg:pr-4">{r.right}</div>}
        </li>
      ))}
    </ul>
  );
}

/** One measure across named rows. The value is printed on every row, so it is also the table. */
export function BarList({ rows, max }: { rows: { key: string; label: string; value: number; text: string; hint?: string }[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.key} title={`${r.label}: ${r.text}${r.hint ? `, ${r.hint}` : ""}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums"><span className="font-medium">{r.text}</span>{r.hint && <span className="ml-2 text-xs text-muted-foreground">{r.hint}</span>}</span>
          </div>
          <div className="mt-1.5 h-2 rounded-r-[4px] bg-muted">
            <div className="h-full rounded-r-[4px] bg-chart-1" style={{ width: `${Math.min(100, Math.max(0, (r.value / top) * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
