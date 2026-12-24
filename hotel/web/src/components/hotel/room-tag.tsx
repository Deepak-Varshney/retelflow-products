import { Ban, BedDouble, BrushCleaning, Check, Paintbrush, type LucideIcon } from "lucide-react";
import { LABELS, type RoomState } from "@/lib/types";
import { cn } from "@/lib/utils";

const BAND: Record<RoomState, { word: string; colour: string; icon: LucideIcon }> = {
  vacant_dirty: { word: "Dirty", colour: "bg-dirty", icon: BrushCleaning },
  vacant_cleaning: { word: "Cleaning", colour: "bg-cleaning", icon: Paintbrush },
  vacant_ready: { word: "Ready", colour: "bg-ready", icon: Check },
  occupied_dirty: { word: "Dirty", colour: "bg-dirty", icon: BrushCleaning },
  occupied_cleaning: { word: "Cleaning", colour: "bg-cleaning", icon: Paintbrush },
  occupied_ready: { word: "Guest", colour: "bg-occupied", icon: BedDouble },
  blocked: { word: "Blocked", colour: "bg-blocked", icon: Ban },
};

/**
 * A room as a brass key tag. The band shows its state. `out` leaves the empty hook because the guest has the key;
 * when it changes, the tag lifts off.
 */
export function RoomTag({ number, state, size = "md", out = state.startsWith("occupied"), className }: { number: string; state: RoomState; size?: "sm" | "md" | "lg"; out?: boolean; className?: string }) {
  const band = BAND[state];
  return (
    <span role="img" aria-label={`Room ${number}, ${LABELS[state]}`} title={`Room ${number}, ${LABELS[state]}`} data-size={size} data-out={out || undefined} className={cn("room-tag", className)}>
      <span className="room-tag-slot" />
      <span className="room-tag-face brass" />
      <span className="room-tag-number" data-long={number.length > 4 || undefined}>{number}</span>
      <span className={cn("room-tag-band", band.colour)}>{size === "sm" ? <band.icon /> : band.word}</span>
    </span>
  );
}
