"use client";

import { useState } from "react";
import { BedDouble, CircleQuestionMark, DoorClosed, Hand, type LucideIcon } from "lucide-react";
import { ResponsiveDialog } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { LABELS, SKIP_REASONS, type HkRoom, type SkipReason } from "@/lib/types";

const ICONS: Record<SkipReason, LucideIcon> = { do_not_disturb: DoorClosed, refused: Hand, guest_inside: BedDouble, other: CircleQuestionMark };

/** One tap on a reason saves it. The note is optional and is typed first. */
export function SkipSheet({ room, onClose, onSkip }: { room: HkRoom | null; onClose: () => void; onSkip: (room: HkRoom, reason: SkipReason, note: string) => void }) {
  const [note, setNote] = useState("");
  const [shown, setShown] = useState(room);
  if (room && room !== shown) {
    setShown(room);
    setNote("");
  }
  return (
    <ResponsiveDialog title={`Room ${shown?.number ?? ""} not cleaned`} description="Tap the reason." open={Boolean(room)} onOpenChange={(open) => !open && onClose()}>
      <div className="grid gap-3 overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label="Note, optional" placeholder="Note (optional)" className="h-11" />
        <div className="grid grid-cols-2 gap-2.5">
          {SKIP_REASONS.map((reason) => {
            const Icon = ICONS[reason];
            return (
              <button key={reason} type="button" onClick={() => room && onSkip(room, reason, note)} className="press flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border bg-muted/60 p-3 text-center font-medium">
                <Icon className="size-6 text-muted-foreground" />
                {LABELS[reason]}
              </button>
            );
          })}
        </div>
      </div>
    </ResponsiveDialog>
  );
}
