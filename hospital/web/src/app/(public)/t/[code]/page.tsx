import type { Metadata } from "next";
import { api } from "@/api/base";
import { PublicToken } from "@/components/clinical/public-token";
import type { PublicTokenStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Your token", referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const first = await api<PublicTokenStatus>(`/public/token/${encodeURIComponent(code)}`);
  if (first.success) return <PublicToken code={code} first={first.data} />;
  const ended = /not valid|is over/i.test(first.message);
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm place-content-center px-6 text-center">
      <h1 className="text-xl font-bold">{ended ? first.message : "This page could not load"}</h1>
      <p className="mt-2 text-muted-foreground">{ended ? "Ask at reception if you need help." : "Pull down to try again in a moment."}</p>
    </main>
  );
}
