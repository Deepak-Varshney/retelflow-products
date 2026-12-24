import type { Tone } from "@/components/kit";
import type { RequestStatus, StaffDayStatus } from "@/lib/types";

export const DAY_TONES: Record<StaffDayStatus, Tone> = { present: "success", absent: "danger", half_day: "warning", leave: "info" };
export const REQUEST_TONES: Record<RequestStatus, Tone> = { pending: "warning", approved: "success", rejected: "danger", cancelled: "default" };
