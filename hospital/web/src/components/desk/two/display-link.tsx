"use client";

import { useSyncExternalStore } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const never = () => () => {};

/** The full address, so it can be typed into the waiting-room TV. */
export function DisplayLink({ path }: { path: string }) {
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const link = origin + path;
  const copy = () => void Promise.resolve(navigator.clipboard?.writeText(link)).then(() => (navigator.clipboard ? toast.success("Link copied") : toast.error("Copy is blocked here. Select the link instead.")), () => toast.error("Copy is blocked here. Select the link instead."));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 rounded-md bg-muted px-2.5 py-1.5 font-sans text-sm break-all select-all">{link}</code>
      <Button variant="outline" onClick={copy}><Copy />Copy</Button>
      <Button variant="outline" nativeButton={false} render={<a href={path} target="_blank" rel="noreferrer" />}><ExternalLink />Open</Button>
    </div>
  );
}
