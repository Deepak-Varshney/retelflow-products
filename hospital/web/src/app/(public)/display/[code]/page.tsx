import type { Metadata } from "next";
import { api } from "@/api/base";
import { PublicBoard } from "@/components/clinical/public-board";
import type { PublicDisplay } from "@/lib/types";

export const metadata: Metadata = { title: "Waiting room", referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const first = await api<PublicDisplay>(`/public/display/${encodeURIComponent(code)}`);
  if (first.success) return <PublicBoard code={code} first={first.data} />;
  const ended = /not valid|is over/i.test(first.message);
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm place-content-center px-6 text-center">
      <h1 className="text-xl font-bold">{ended ? first.message : "This page could not load"}</h1>
      <p className="mt-2 text-muted-foreground">{ended ? "Ask at reception if you need help." : "Pull down to try again in a moment."}</p>
    </main>
  );
}
