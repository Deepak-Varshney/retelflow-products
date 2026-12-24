import Link from "next/link";
import { cn } from "@/lib/utils";

/** A row of choices that scrolls sideways when it does not fit. */
export function LinkChips({ options, value, label }: { options: { value: string; label: string; href: string }[]; value: string; label: string }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 mb-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <div className="flex w-max gap-2">
        {options.map((o) => (
          <Link key={o.value} href={o.href} replace scroll={false} aria-current={o.value === value ? "page" : undefined} className={cn("press flex min-h-11 items-center rounded-full border bg-card px-4 text-sm font-medium whitespace-nowrap lg:min-h-9", o.value === value && "border-primary bg-primary text-primary-foreground")}>
            {o.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** A chip that is really a checkbox or radio, so it posts with a form. */
export function ChoiceChip({ children, ...input }: { children: React.ReactNode } & React.ComponentProps<"input">) {
  return (
    <label className="press relative flex min-h-11 cursor-pointer items-center rounded-full border border-input bg-card px-4 text-sm font-medium has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <input {...input} className="absolute inset-0 cursor-pointer appearance-none rounded-full outline-none" />
      <span className="pointer-events-none">{children}</span>
    </label>
  );
}
