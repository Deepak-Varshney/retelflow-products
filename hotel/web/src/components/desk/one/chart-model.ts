import { addDays } from "@/lib/format";
import type { Calendar, CalendarBar, Day, Id } from "@/lib/types";
import { daysBetween, earlier, later } from "./util";

export type ChartRoom = Calendar["groups"][number]["rooms"][number];
export type StayBar = Extract<CalendarBar, { kind: "stay" }>;
export type Change = { kind: "move"; id: Id; from: Id; to: Id } | { kind: "dates"; id: Id; checkIn: Day; checkOut: Day };

export const endOf = (bar: CalendarBar) => addDays(bar.start, bar.nights);

/** Where a bar sits, in day columns. It starts and ends in the middle of a day, so changeovers read. */
export function span(bar: CalendarBar, from: Day, days: number) {
  const start = daysBetween(from, bar.start);
  const end = start + bar.nights;
  const cut = bar.start === from && (bar.kind === "stay" ? bar.checkIn : bar.from) < from;
  return { left: cut ? 0 : start + 0.5, right: Math.min(days, end + 0.5), cut };
}

/** Can the arrival or departure edge be dragged here? Not when it is outside the window or belongs to another room's part of the stay. */
export const hasStart = (bar: StayBar, from: Day) => bar.status === "booked" && bar.start === bar.checkIn && bar.checkIn >= from;
export const hasEnd = (bar: StayBar, until: Day) => bar.status !== "checked_out" && endOf(bar) === bar.checkOut && bar.checkOut < until;

export const clash = (room: ChartRoom, from: Day, to: Day, ignore?: Id) => room.bars.find((b) => b.id !== ignore && b.start < to && endOf(b) > from);

/** The nights a move takes with it. A guest already in house keeps the old room for past nights. */
export const movingFrom = (bar: StayBar, businessDate: Day) => (bar.status === "in_house" ? later(bar.start, businessDate) : bar.start);

/** The chart as it will be once the server agrees. Rooms that do not change keep their identity, so their rows do not draw again. */
export function applyChange(calendar: Calendar, change: Change): Calendar {
  const until = addDays(calendar.from, calendar.days);
  const edit = (fn: (room: ChartRoom) => ChartRoom): Calendar => ({ ...calendar, groups: calendar.groups.map((g) => ({ ...g, rooms: g.rooms.map(fn) })) });

  if (change.kind === "move") {
    const bar = calendar.groups.flatMap((g) => g.rooms).find((r) => r._id === change.from)?.bars.find((b): b is StayBar => b.kind === "stay" && b.id === change.id);
    if (!bar) return calendar;
    const start = movingFrom(bar, calendar.businessDate);
    const stays = daysBetween(bar.start, start);
    return edit((room) => {
      if (room._id === change.from) return { ...room, bars: room.bars.flatMap((b) => (b !== bar ? [b] : stays > 0 ? [{ ...bar, nights: stays }] : [])) };
      if (room._id === change.to) return { ...room, bars: [...room.bars, { ...bar, start, nights: bar.nights - stays }] };
      return room;
    });
  }

  return edit((room) => {
    if (!room.bars.some((b) => b.id === change.id)) return room;
    const bars = room.bars.map((b) => {
      if (b.kind !== "stay" || b.id !== change.id) return b;
      const start = b.start === later(b.checkIn, calendar.from) ? later(change.checkIn, calendar.from) : b.start;
      const end = endOf(b) === earlier(b.checkOut, until) ? earlier(change.checkOut, until) : endOf(b);
      return { ...b, checkIn: change.checkIn, checkOut: change.checkOut, start, nights: daysBetween(start, end) };
    });
    return { ...room, bars: bars.filter((b) => b.nights > 0) };
  });
}
