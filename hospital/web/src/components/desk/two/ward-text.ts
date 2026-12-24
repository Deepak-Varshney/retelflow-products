import type { BedStatus, WardType } from "@/lib/types";

export const WARD_TYPE_TEXT: Record<WardType, string> = { general: "General", semi_private: "Semi-private", private: "Private", emergency: "Emergency", icu: "ICU", ccu: "CCU", iccu: "ICCU", nicu: "NICU" };

export const BED_LOOK: Record<BedStatus, { text: string; box: string }> = {
  free: { text: "Free", box: "border-success/40 bg-success/8 text-success" },
  occupied: { text: "Occupied", box: "border-primary/30 bg-accent text-accent-foreground" },
  cleaning: { text: "Cleaning", box: "border-warning/40 bg-warning/10 text-warning" },
  blocked: { text: "Blocked", box: "border-dashed bg-muted text-muted-foreground" },
};
