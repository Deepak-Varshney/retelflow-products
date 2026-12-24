"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copies a page of this site with its full address. */
export function CopyLink({ path }: { path: string }) {
  const copy = async () => {
    const link = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast(link);
    }
  };
  return <Button type="button" variant="outline" onClick={copy}><Copy />Copy link</Button>;
}
