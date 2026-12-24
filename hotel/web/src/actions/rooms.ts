"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import { toPaise } from "@/lib/format";
import type { Id, Room, RoomBlock, RoomType } from "@/lib/types";

const PATHS = ["/rooms", "/housekeeping/board", "/calendar", "/front-desk"];
const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function saveRoomType(id: Id | null, form: FormData): Promise<Result<RoomType>> {
  const money: Record<string, number> = {};
  for (const [key, label] of [["basePaise", "weekday price"], ["weekendPaise", "weekend price"], ["extraAdultPaise", "extra adult price"], ["extraChildPaise", "extra child price"]]) {
    const value = toPaise(field(form, key) || "0");
    if (value === null) return { success: false, message: `Check the ${label}.` };
    money[key] = value;
  }
  const baseOccupancy = Number(field(form, "baseOccupancy"));
  const maxOccupancy = Number(field(form, "maxOccupancy"));
  if (maxOccupancy < baseOccupancy) return { success: false, message: "The most guests cannot be less than the guests included." };
  const body: Record<string, unknown> = {
    name: field(form, "name"),
    code: field(form, "code").toUpperCase(),
    description: field(form, "description"),
    amenities: field(form, "amenities").split(",").map((a) => a.trim()).filter(Boolean),
    baseOccupancy,
    maxOccupancy,
    ...money,
  };
  if (id) body.active = form.get("active") !== "no";
  return mutate<RoomType>(id ? `/room-types/${encodeURIComponent(id)}` : "/room-types", id ? "PATCH" : "POST", body, PATHS);
}

/** "101-108, 110" to every number in it. Leading zeros are kept. */
function expandNumbers(value: string): string[] | null {
  const out: string[] = [];
  for (const part of value.split(/[\s,]+/).filter(Boolean)) {
    const range = /^([A-Za-z]*)(\d+)-\1?(\d+)$/.exec(part);
    if (!range) {
      out.push(part);
      continue;
    }
    const [from, to] = [Number(range[2]), Number(range[3])];
    if (to < from || to - from > 99) return null;
    for (let n = from; n <= to; n++) out.push(range[1] + String(n).padStart(range[2].length, "0"));
  }
  return [...new Set(out)];
}

export async function addRooms(form: FormData): Promise<Result<Room[]>> {
  const numbers = expandNumbers(field(form, "numbers"));
  if (!numbers?.length) return { success: false, message: "Enter room numbers like 101-108, 110." };
  const result = await mutate<Room[]>("/rooms", "POST", { numbers, floor: field(form, "floor"), type: field(form, "type"), note: field(form, "note") || undefined }, PATHS);
  return result.success ? { ...result, message: numbers.length === 1 ? "Room added" : `${numbers.length} rooms added` } : result;
}

export async function saveRoom(id: Id, form: FormData): Promise<Result<Room>> {
  const body: Record<string, unknown> = { number: field(form, "number"), floor: field(form, "floor"), type: field(form, "type"), note: field(form, "note") };
  if (form.has("active")) body.active = form.get("active") !== "no";
  return mutate<Room>(`/rooms/${encodeURIComponent(id)}`, "PATCH", body, PATHS);
}

export async function blockRoom(form: FormData): Promise<Result<RoomBlock>> {
  const [from, to] = [field(form, "from"), field(form, "to")];
  if (to <= from) return { success: false, message: "The room must open again after the first blocked night." };
  return mutate<RoomBlock>("/room-blocks", "POST", { room: field(form, "room"), from, to, reason: field(form, "reason") }, PATHS);
}

export async function releaseRoom(id: Id): Promise<Result<RoomBlock>> {
  return mutate<RoomBlock>(`/room-blocks/${encodeURIComponent(id)}/release`, "PATCH", undefined, [...PATHS, "/maintenance"]);
}
