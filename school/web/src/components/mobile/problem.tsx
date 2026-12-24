"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CircleAlert } from "lucide-react";
import { EmptyState } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";

/** Shown in place of a page's content when its data did not load, so an error never looks like an empty list. */
export function Problem({ message, title = "This page did not load" }: { message: string; title?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon={CircleAlert} title={title} text={message}>
        <Button variant="outline" size="lg" disabled={pending} onClick={() => start(() => router.refresh())}>{pending ? "Loading" : "Try again"}</Button>
      </EmptyState>
    </div>
  );
}
