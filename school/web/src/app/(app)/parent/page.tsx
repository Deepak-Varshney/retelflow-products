import type { Metadata } from "next";
import { Users } from "lucide-react";
import { api } from "@/api/base";
import { rememberedChild } from "@/components/family/child";
import { ChildTabs } from "@/components/family/child-tabs";
import { LearnerBody, TodaySentence } from "@/components/family/home";
import { EmptyState } from "@/components/kit/layout";
import { LiveRefresh } from "@/components/kit/live-refresh";
import { Problem } from "@/components/mobile/problem";
import { dayName, longDay } from "@/components/mobile/say";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { ParentHome } from "@/lib/types";

export const metadata: Metadata = { title: "Today" };

export default async function ParentHomePage({ searchParams }: { searchParams: Promise<Params> }) {
  const [query, remembered] = await Promise.all([searchParams, rememberedChild()]);
  await requireAccess("students");
  const student = query.student ?? remembered;
  let result = await api<ParentHome>("/home/parent", { query: { student } });
  // The remembered child can belong to someone else who used this phone.
  if (!result.success && student) result = await api<ParentHome>("/home/parent");
  if (!result.success) return <Problem title="Today did not load" message={result.message} />;
  const { children, selected } = result.data;
  if (!selected) return <div className="rounded-xl border bg-card"><EmptyState icon={Users} title="No child is linked to this login yet" text="Ask the school office to link your child to this phone number." /></div>;

  return (
    <>
      <LiveRefresh seconds={60} />
      <ChildTabs students={children.toSorted((a, b) => a.name.localeCompare(b.name))} selected={selected.student._id} path="/parent" />
      <header className="mb-3 flex items-baseline justify-between gap-4">
        <h1 className="text-xl leading-tight font-semibold">{children.length > 1 ? dayName(selected.date) : selected.student.name}</h1>
        <p className="shrink-0 text-sm text-muted-foreground">{children.length > 1 ? longDay(selected.date) : (selected.student.section?.label ?? longDay(selected.date))}</p>
      </header>
      <div key={selected.student._id} className="page-in grid gap-6">
        <TodaySentence home={selected} />
        <LearnerBody home={selected} base="/parent" />
      </div>
    </>
  );
}
