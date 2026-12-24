import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { PatientBand } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Wristband } from "./wristband";

/** The patient band, pinned for the whole screen. On phones it replaces the app bars, so it carries the way back. */
export function PatientPin({ patient, meta, back, children }: { patient: PatientBand; meta?: React.ReactNode; back: { href: string; label: string }; children?: React.ReactNode }) {
  return (
    <div data-focus-screen className="no-print sticky top-[var(--pin)] z-20 -mx-4 -mt-5 mb-4 border-b bg-background px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 lg:-mx-8 lg:-mt-7 lg:mb-6 lg:px-8 lg:pt-3">
      <div className="flex items-center gap-1">
        <Link href={back.href} aria-label={back.label} title={back.label} className="press -ml-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted"><ArrowLeft className="size-5" /></Link>
        <div className="min-w-0 flex-1 lg:max-w-2xl"><Wristband patient={patient} meta={meta} /></div>
      </div>
      {children}
    </div>
  );
}

/** Main actions at the bottom edge on phones and tablets, at the foot of the page on desktop. */
export function ActionBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-card px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:sticky lg:bottom-4 lg:mt-6 lg:rounded-xl lg:border lg:py-3">
      <div className={cn("mx-auto max-w-3xl lg:max-w-none", className)}>{children}</div>
    </div>
  );
}

export function Notice({ tone = "warning", icon, children, className }: { tone?: "danger" | "warning" | "success" | "plain"; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const colour = { danger: "bg-danger-soft text-destructive", warning: "bg-warning-soft text-warning", success: "bg-success-soft text-success", plain: "bg-raised text-foreground" }[tone];
  return <div className={cn("flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", colour, className)}>{icon}<div className="min-w-0 flex-1">{children}</div></div>;
}
