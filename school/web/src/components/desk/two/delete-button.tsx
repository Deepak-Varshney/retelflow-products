"use client";

import { useRouter } from "next/navigation";
import { ConfirmButton } from "@/components/kit";
import type { Result } from "@/lib/base-types";

/** Deletes the record this page shows, then opens the list. */
export function DeleteButton({ action, to, title, text }: { action: () => Promise<Result>; to: string; title: string; text?: string }) {
  const router = useRouter();
  const run = async () => {
    const result = await action();
    if (result.success) router.push(to);
    return result;
  };
  return <ConfirmButton variant="destructive" label="Delete" title={title} text={text} action={run} successMessage="Deleted" />;
}
