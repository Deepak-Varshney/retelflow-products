import { DoorClosed, LogIn, LogOut, UsersRound, Wrench } from "lucide-react";
import { shortDate } from "@/lib/format";
import { LABELS, type HkRoom, type HkState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { people } from "../helpers";

export type Step = "todo" | "doing" | "done" | "skipped" | "blocked";

export function stepOf(room: HkRoom): Step {
  if (room.state === "blocked") return "blocked";
  if (room.hk === "cleaning") return "doing";
  if (room.hk === "clean" || room.hk === "inspected") return "done";
  return room.task?.status === "skipped" ? "skipped" : "todo";
}

/** The same room after a tap, shown before the server answers. */
export function withState(room: HkRoom, hk: HkState): HkRoom {
  const suffix = hk === "clean" || hk === "inspected" ? "ready" : hk;
  const state = room.state === "blocked" ? room.state : (`${room.state.startsWith("occupied") ? "occupied" : "vacant"}_${suffix}` as HkRoom["state"]);
  const status = hk === "dirty" ? "todo" : hk === "cleaning" ? "doing" : "done";
  return { ...room, hk, state, task: room.task && { ...room.task, status, skipReason: null } };
}

export const taskName = (room: HkRoom) => (room.task ? LABELS[room.task.type] : room.typeName);

/** The few facts that change how a room is cleaned. */
export function RoomFacts({ room, className }: { room: HkRoom; className?: string }) {
  const facts = [
    room.departingToday && { icon: LogOut, text: "Leaving today", tone: "text-foreground" },
    room.arrivingToday && { icon: LogIn, text: room.eta ? `Guest arriving ${room.eta}` : "Guest arriving today", tone: "font-medium text-warning" },
    room.people && { icon: UsersRound, text: people(room.people), tone: "" },
    room.openTickets > 0 && { icon: Wrench, text: `${room.openTickets} repair${room.openTickets === 1 ? "" : "s"} open`, tone: "text-destructive" },
    room.blockedUntil && { icon: DoorClosed, text: `Blocked until ${shortDate(room.blockedUntil)}`, tone: "" },
  ].filter((f) => f !== false && f !== null && f !== "");
  if (!facts.length) return null;
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground", className)}>
      {facts.map((f) => <li key={f.text} className={cn("flex items-center gap-1.5", f.tone)}><f.icon className="size-4 shrink-0" />{f.text}</li>)}
    </ul>
  );
}
