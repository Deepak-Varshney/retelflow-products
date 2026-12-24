"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Org } from "@/lib/base-types";

export function PrintButton({ label = "Print" }: { label?: string }) {
  return <Button variant="outline" className="no-print" onClick={() => window.print()}><Printer />{label}</Button>;
}

/** The organisation's heading for printed documents. */
export function Letterhead({ org, title, children }: { org: Pick<Org, "name" | "address" | "city" | "state" | "pincode" | "phone" | "email" | "gstin" | "logoUrl">; title?: string; children?: React.ReactNode }) {
  const place = [org.address, org.city, org.state, org.pincode].filter(Boolean).join(", ");
  const contact = [org.phone, org.email, org.gstin && `GSTIN ${org.gstin}`].filter(Boolean).join("  |  ");
  return (
    <header className="mb-5 flex items-start justify-between gap-6 border-b-2 border-foreground/80 pb-4">
      <div className="flex min-w-0 items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {org.logoUrl && <img src={org.logoUrl} alt="" className="h-12 w-auto" />}
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight font-semibold">{org.name}</p>
          {place && <p className="mt-1 text-xs text-muted-foreground">{place}</p>}
          {contact && <p className="text-xs text-muted-foreground">{contact}</p>}
        </div>
      </div>
      <div className="shrink-0 text-right text-sm">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </header>
  );
}
