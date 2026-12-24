"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Ban, ChevronRight, KeyRound, Lock } from "lucide-react";
import { RoomTag } from "@/components/hotel/room-tag";
import { addDays, money, shortDate, weekdayDate } from "@/lib/format";
import type { Calendar, CalendarBar, Day, RoomState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LinkButton } from "./bits";
import { endOf, type ChartRoom, type StayBar } from "./chart-model";
import { StickyBar } from "./parts";

type Entry<B extends CalendarBar = CalendarBar> = { room: ChartRoom; bar: B };

function dayLists(calendar: Calendar, day: Day, typeId: string) {
  const arriving: Entry<StayBar>[] = [];
  const staying: Entry<StayBar>[] = [];
  const leaving: Entry<StayBar>[] = [];
  const blocked: Entry[] = [];
  const free: { name: string; rooms: ChartRoom[] }[] = [];
  for (const group of calendar.groups) {
    if (typeId && group.type._id !== typeId) continue;
    const open: ChartRoom[] = [];
    for (const room of group.rooms) {
      let tonight = false;
      for (const bar of room.bars) {
        const covers = bar.start <= day && endOf(bar) > day;
        tonight ||= covers;
        if (bar.kind === "block") {
          if (covers) blocked.push({ room, bar });
        } else if (bar.checkOut === day && endOf(bar) === day) leaving.push({ room, bar });
        else if (covers) (bar.checkIn === day ? arriving : staying).push({ room, bar });
      }
      if (!tonight) open.push(room);
    }
    if (open.length) free.push({ name: group.type.name, rooms: open });
  }
  return { arriving, staying, leaving, blocked, free };
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section className="mt-5">
      <h2 className="mb-2 flex items-baseline gap-2 text-base font-semibold">{title}<span className="font-sans text-sm font-normal text-muted-foreground tabular-nums">{count}</span></h2>
      {children}
    </section>
  );
}

/** One day at a time, for phones. Move and extend are buttons on the stay. */
export function DayView({ calendar, typeId, canBook }: { calendar: Calendar; typeId: string; canBook: boolean }) {
  // The first day of the window is there only so its departures are known, so the strip starts a day later.
  const strip = calendar.summary.slice(1);
  const [picked, setPicked] = useState<Day>("");
  const day = strip.find((d) => d.date === picked)?.date ?? strip.find((d) => d.date === calendar.businessDate)?.date ?? strip[0]?.date ?? calendar.from;
  const lists = useMemo(() => dayLists(calendar, day, typeId), [calendar, day, typeId]);
  const today = day === calendar.businessDate;
  /** Cleaning state is known only for today. */
  const look = (room: ChartRoom, guest: boolean): RoomState => (today ? room.state : guest ? "occupied_ready" : "vacant_ready");

  const stays = (entries: Entry<StayBar>[], line: (bar: StayBar) => string, out: (bar: StayBar) => boolean) => (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {entries.map(({ room, bar }) => (
        <li key={`${room._id}${bar.id}`}>
          <Link href={`/stays/${bar.id}`} prefetch={false} className="flex min-h-17 items-center gap-3 px-3 py-2 transition-colors active:bg-muted">
            <RoomTag number={room.number} state={look(room, true)} out={out(bar)} size="sm" className="text-[0.62rem]" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-medium"><span className="truncate">{bar.guestName}</span>{bar.status === "in_house" && <KeyRound aria-label="In house" className="size-3.5 shrink-0 text-occupied" />}{bar.roomLocked && <Lock aria-label="Asked for this room" className="size-3 shrink-0 text-muted-foreground" />}</span>
              <span className="block truncate text-sm text-muted-foreground">{line(bar)}</span>
            </span>
            {bar.duePaise > 0 && <span className="shrink-0 text-right text-xs leading-tight font-semibold text-primary tabular-nums">{money(bar.duePaise)}<span className="block font-normal">due</span></span>}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div>
      <div role="group" aria-label="Choose a day" className="no-scrollbar -mx-4 flex scroll-px-4 snap-x gap-1.5 overflow-x-auto px-4 pb-1">
        {strip.map((d) => {
          const on = d.date === day;
          return (
            <button key={d.date} type="button" aria-pressed={on} aria-label={`${weekdayDate(d.date)}, ${d.free} free`} onClick={() => setPicked(d.date)} className={cn("press flex h-16 w-14 shrink-0 cursor-pointer snap-start flex-col items-center justify-center rounded-xl border bg-card text-[0.7rem] leading-tight text-muted-foreground", on && "border-primary bg-primary text-primary-foreground")}>
              {d.date === calendar.businessDate ? "Today" : weekdayDate(d.date).slice(0, 3)}
              <span className={cn("text-base font-semibold text-foreground tabular-nums", on && "text-primary-foreground")}>{Number(d.date.slice(8))}</span>
              <span className="tabular-nums">{d.free === 0 ? "Full" : `${d.free} free`}</span>
            </button>
          );
        })}
      </div>

      <div key={day} className="page-in">
        <Section title="Arriving" count={lists.arriving.length}>{stays(lists.arriving, (b) => `leaves ${shortDate(b.checkOut)}`, (b) => b.status === "in_house")}</Section>
        <Section title="Leaving" count={lists.leaving.length}>{stays(lists.leaving, (b) => (b.status === "checked_out" ? "checked out" : `came ${shortDate(b.checkIn)}`), (b) => b.status === "in_house")}</Section>
        <Section title="Staying" count={lists.staying.length}>{stays(lists.staying, (b) => `leaves ${shortDate(b.checkOut)}`, (b) => b.status !== "checked_out")}</Section>
        <Section title="Free tonight" count={lists.free.reduce((n, g) => n + g.rooms.length, 0)}>
          <div className="divide-y rounded-xl border bg-card">
            {lists.free.map((group) => (
              <div key={group.name} className="p-3">
                <p className="mb-2 text-sm text-muted-foreground">{group.name}</p>
                <div className="flex flex-wrap gap-2.5">
                  {group.rooms.map((room) => {
                    const tag = <RoomTag number={room.number} state={look(room, false)} out={false} size="sm" />;
                    return canBook && day >= calendar.businessDate ? <Link key={room._id} prefetch={false} href={`/reservations/new?room=${room._id}&checkIn=${day}&checkOut=${addDays(day, 1)}`} className="press rounded-xl">{tag}</Link> : <span key={room._id}>{tag}</span>;
                  })}
                </div>
              </div>
            ))}
          </div>
        </Section>
        <Section title="Blocked" count={lists.blocked.length}>
          <ul className="divide-y rounded-xl border bg-card">
            {lists.blocked.map(({ room, bar }) => bar.kind === "block" && (
              <li key={bar.id} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm"><Ban className="size-4 shrink-0 text-blocked" /><span className="font-semibold">{room.number}</span><span className="min-w-0 flex-1 truncate text-muted-foreground">{bar.reason}, until {shortDate(bar.to)}</span></li>
            ))}
          </ul>
        </Section>
      </div>

      {canBook && day >= calendar.businessDate && (
        <StickyBar><LinkButton href={`/reservations/new?checkIn=${day}&checkOut=${addDays(day, 1)}`} size="lg" className="h-12 w-full text-base">New booking for {shortDate(day)}</LinkButton></StickyBar>
      )}
    </div>
  );
}
