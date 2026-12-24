import type { Metadata } from "next";
import { api } from "@/api/base";
import { LearnerBody, NextClass } from "@/components/family/home";
import { LiveRefresh } from "@/components/kit/live-refresh";
import { Problem } from "@/components/mobile/problem";
import { dayName, longDay } from "@/components/mobile/say";
import { requireAccess } from "@/lib/session";
import type { LearnerHome } from "@/lib/types";

export const metadata: Metadata = { title: "Today" };

export default async function StudentHomePage() {
  const [, result] = await Promise.all([requireAccess("students"), api<LearnerHome>("/home/student")]);
  if (!result.success) return <Problem title="Your day did not load" message={result.message} />;
  const home = result.data;
  return (
    <>
      <LiveRefresh seconds={60} />
      <header className="mb-4 flex items-baseline justify-between gap-4">
        <h1 className="text-[1.75rem] leading-none font-bold">{dayName(home.date)}</h1>
        <p className="text-sm text-muted-foreground">{longDay(home.date)}</p>
      </header>
      <div className="mb-6"><NextClass home={home} /></div>
      <LearnerBody home={home} base="/student" />
    </>
  );
}
