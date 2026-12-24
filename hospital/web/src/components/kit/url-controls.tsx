"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const href = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next.size ? `${pathname}?${next}` : pathname;
  };
  return { params, href, pending, set: (changes: Record<string, string>) => start(() => router.replace(href(changes), { scroll: false })) };
}

export function SearchInput({ placeholder = "Search", name = "search", className }: { placeholder?: string; name?: string; className?: string }) {
  const { params, set, pending } = useUrlState();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className={cn("relative w-full sm:w-64", className)}>
      {pending ? <Spinner className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /> : <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
      <Input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        defaultValue={params.get(name) ?? ""}
        onChange={(e) => {
          const value = e.target.value.trim();
          clearTimeout(timer.current);
          timer.current = setTimeout(() => set({ [name]: value }), 300);
        }}
        className="h-9 bg-card pl-9"
      />
    </div>
  );
}

/** `label` is also the choice that clears the filter. */
export function FilterSelect({ name, label, options, className }: { name: string; label: string; options: Option[]; className?: string }) {
  const { params, set } = useUrlState();
  return (
    <NativeSelect aria-label={label} value={params.get(name) ?? ""} onChange={(e) => set({ [name]: e.target.value })} className={cn("[&>select]:h-9 [&>select]:bg-card", className)}>
      <NativeSelectOption value="">{label}</NativeSelectOption>
      {options.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
    </NativeSelect>
  );
}

export function DateFilter({ name = "date", label = "Date", fallback }: { name?: string; label?: string; fallback?: string }) {
  const { params, set } = useUrlState();
  const value = params.get(name) ?? fallback ?? "";
  return <Input key={value} type="date" aria-label={label} defaultValue={value} onChange={(e) => (e.target.value || !fallback) && set({ [name]: e.target.value })} className="h-9 w-36 bg-card px-2 sm:w-40 sm:px-3" />;
}

/** Tabs kept in the URL. The first option is the default. */
export function Segmented({ name, options, className }: { name: string; options: Option[]; className?: string }) {
  const { params, href } = useUrlState();
  const current = params.get(name) ?? options[0]?.value;
  return (
    <div className={cn("no-print no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0", className)}>
      <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
        {options.map((o, i) => (
          <Link key={o.value} href={href({ [name]: i === 0 ? "" : o.value })} replace scroll={false} aria-current={o.value === current ? "page" : undefined} className={cn("press flex h-10 items-center rounded-md px-3.5 text-sm whitespace-nowrap text-muted-foreground lg:h-8", o.value === current && "bg-card font-medium text-foreground shadow-xs")}>
            {o.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Pager({ total, page, limit }: { total: number; page: number; limit: number }) {
  const { href } = useUrlState();
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages === 1) return null;
  const step = (to: number, label: string, icon: React.ReactNode) =>
    to < 1 || to > pages ? (
      <span aria-hidden className="grid size-11 place-items-center rounded-lg border opacity-40 lg:size-9">{icon}</span>
    ) : (
      <Link href={href({ page: String(to) })} aria-label={label} className="press grid size-11 place-items-center rounded-lg border bg-card hover:bg-muted lg:size-9">{icon}</Link>
    );
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
      <span className="tabular-nums">{(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total.toLocaleString("en-IN")}</span>
      <div className="flex gap-2">
        {step(page - 1, "Previous page", <ChevronLeft className="size-4" />)}
        {step(page + 1, "Next page", <ChevronRight className="size-4" />)}
      </div>
    </div>
  );
}
