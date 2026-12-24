"use server";

import { revalidatePath } from "next/cache";
import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { HkBoard, HkRoom, HkState, Id, SkipReason, TaskType } from "@/lib/types";

const PATHS = ["/housekeeping", "/housekeeping/board"];
const room = (id: Id) => `/housekeeping/rooms/${encodeURIComponent(id)}`;

export async function setRoomState(id: Id, hk: HkState): Promise<Result<HkRoom>> {
  return mutate<HkRoom>(room(id), "PATCH", { hk }, PATHS);
}

const DIRECT: Record<HkState, HkState[]> = { dirty: ["cleaning", "clean"], cleaning: ["clean", "dirty"], clean: ["inspected", "dirty"], inspected: ["dirty"] };

/** Undo. The server allows only some moves, so others go back through "dirty". */
export async function restoreRoomState(id: Id, from: HkState, to: HkState): Promise<Result> {
  const steps: HkState[] = DIRECT[from].includes(to) ? [to] : to === "inspected" ? ["dirty", "clean", "inspected"] : ["dirty", to];
  let result: Result = { success: true };
  for (const hk of steps) {
    result = await api(room(id), { method: "PATCH", body: { hk } });
    if (!result.success) break;
  }
  for (const path of PATHS) revalidatePath(path);
  return result;
}

export async function skipRoom(id: Id, hk: HkState, skip: SkipReason, note: string): Promise<Result<HkRoom>> {
  // A room already being cleaned goes back to dirty first, or it stays on the list as "cleaning".
  if (hk === "cleaning") {
    const back = await mutate<HkRoom>(room(id), "PATCH", { hk: "dirty" }, PATHS);
    if (!back.success) return back;
  }
  return mutate<HkRoom>(room(id), "PATCH", { skip, note: note.trim() || undefined }, PATHS);
}

export async function saveRoomNote(id: Id, note: string): Promise<Result<HkRoom>> {
  return mutate<HkRoom>(room(id), "PATCH", { note: note.trim() }, PATHS);
}

export async function assignRooms(rooms: Id[], assignee: Id | null, type?: TaskType): Promise<Result<HkBoard>> {
  return mutate<HkBoard>("/housekeeping/assign", "POST", { rooms, assignee, type }, PATHS);
}
