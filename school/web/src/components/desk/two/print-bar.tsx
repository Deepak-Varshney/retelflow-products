"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/kit";
import { Button } from "@/components/ui/button";

/** Print pages have no app shell, so they bring their own way back. */
export function PrintBar({ label, note }: { label?: string; note?: string }) {
  const router = useRouter();
  return (
    <div className="no-print mb-5 flex items-center justify-between gap-3">
      <Button variant="ghost" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}><ArrowLeft />Back</Button>
      <div className="flex items-center gap-3 text-sm text-muted-foreground">{note}<PrintButton label={label} /></div>
    </div>
  );
}
