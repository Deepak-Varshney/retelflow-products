"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useImperativeHandle, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { Check, IndianRupee, KeyRound, Lock } from "lucide-react";
import { toast } from "sonner";
import { changeDates, moveStay } from "@/actions/stays";
import { RoomTag } from "@/components/hotel/room-tag";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/base-types";
import { addDays, money, shortDate, weekdayDate } from "@/lib/format";
import { LABELS, type Calendar, type Day } from "@/lib/types";
import { cn } from "@/lib/utils";
import { applyChange, clash, endOf, hasEnd, hasStart, movingFrom, span, type Change, type ChartRoom, type StayBar } from "./chart-model";
import { daysBetween, guard, nights, weekdayOf } from "./util";

const ROW = 46;
const GROUP = 28;
const LABEL = 88;
/** Up to this many rooms every row is drawn. Above it, only the rows in view. */
const DRAW_ALL = 40;
const BAR_TOP = 6;

type Item = { top: number; height: number } & ({ kind: "group"; id: string; name: string; count: number } | { kind: "room"; room: ChartRoom; typeId: string; typeName: string });
type RoomItem = Extract<Item, { kind: "room" }>;
type Drag = {
  mode: "move" | "start" | "end" | "new";
  pointer: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  grab: number;
  col: number;
  item: RoomItem;
  bar?: StayBar;
  el?: HTMLElement;
  anchor: number;
  moved: boolean;
  frame: number;
  drop?: { item: RoomItem; ok: boolean };
  from: number;
  to: number;
  ok: boolean;
};

const left = (columns: number) => `calc(${LABEL}px + var(--col) * ${columns})`;
const barText = (b: StayBar) => `${b.guestName}, ${LABELS[b.status]}, ${shortDate(b.checkIn)} to ${shortDate(b.checkOut)}${b.duePaise > 0 ? `, ${money(b.duePaise)} due` : ""}`;

const BAR_LOOK: Record<StayBar["status"], string> = {
  booked: "border-brass bg-[color-mix(in_oklab,var(--brass)_24%,var(--card))]",
  in_house: "border-occupied bg-[color-mix(in_oklab,var(--occupied)_26%,var(--card))]",
  checked_out: "border-border bg-secondary text-muted-foreground",
};
const HATCH = { backgroundImage: "repeating-linear-gradient(135deg, color-mix(in oklab, var(--blocked) 45%, transparent) 0 2px, transparent 2px 8px)" };

const Row = memo(function Row({ room, typeName, top, from, days, movable, last }: { room: ChartRoom; typeName: string; top: number; from: Day; days: number; movable: boolean; last: boolean }) {
  const until = addDays(from, days);
  return (
    <div data-row={room._id} className={cn("absolute inset-x-0", !last && "border-b")} style={{ top, height: ROW }}>
      <div data-label className="sticky left-0 z-10 flex h-full items-center gap-1.5 border-r bg-card pl-2" style={{ width: LABEL }} title={typeName}>
        <RoomTag number={room.number} state={room.state} size="sm" className="text-[0.5rem]" />
        <span className="min-w-0 truncate text-[0.68rem] leading-tight text-muted-foreground">{room.floor && `Fl ${room.floor}`}</span>
      </div>
      {room.bars.map((bar) => {
        const at = span(bar, from, days);
        const box = { left: `calc(${LABEL}px + var(--col) * ${at.left} + 1px)`, width: `calc(var(--col) * ${at.right - at.left} - 2px)`, top: BAR_TOP, height: ROW - BAR_TOP * 2 - 1 };
        if (bar.kind === "block")
          return (
            <div key={bar.id} data-block className="absolute flex items-center overflow-hidden rounded-md border border-blocked/50 bg-card" style={{ ...box, ...HATCH }} title={`Blocked ${shortDate(bar.from)} to ${shortDate(bar.to)}: ${bar.reason}`}>
              <span className="mx-1.5 truncate rounded bg-card px-1.5 text-xs text-muted-foreground">{bar.reason || "Blocked"}</span>
            </div>
          );
        const Icon = bar.status === "in_house" ? KeyRound : bar.status === "checked_out" ? Check : null;
        return (
          <Link
            key={`${bar.id}${bar.start}`}
            href={`/stays/${bar.id}`}
            prefetch={false}
            tabIndex={-1}
            draggable={false}
            data-bar={bar.id}
            aria-label={barText(bar)}
            className={cn(
              "group/bar absolute flex items-center gap-1 overflow-hidden border px-1.5 text-xs font-medium transition-shadow select-none hover:shadow-md data-dragging:opacity-35",
              at.cut ? "rounded-r-md" : "rounded-l-md",
              at.right < days && "rounded-r-md",
              BAR_LOOK[bar.status],
              bar.duePaise > 0 && "border-l-[4px] border-l-primary",
              movable && bar.status !== "checked_out" && "cursor-grab",
            )}
            style={box}
          >
            {Icon && <Icon className="size-3 shrink-0" />}
            <span className="truncate">{bar.guestName}</span>
            {bar.roomLocked && bar.nights > 1 && <Lock className="size-3 shrink-0 opacity-70" />}
            {bar.duePaise > 0 && bar.nights > 1 && <IndianRupee className="ml-auto size-3 shrink-0 text-primary" />}
            {movable && hasStart(bar, from) && <span data-edge="start" className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />}
            {movable && hasEnd(bar, until) && (
              <span data-edge="end" className="absolute inset-y-0 right-0 grid w-2.5 cursor-ew-resize place-items-center opacity-0 group-hover/bar:opacity-100"><span className="h-3.5 w-0.5 rounded-full bg-current opacity-60" /></span>
            )}
          </Link>
        );
      })}
    </div>
  );
});

type CardHandle = { show: (bar: StayBar, box: DOMRect) => void; hide: () => void };

/** Details of the bar under the mouse. It keeps its own state, so showing it never redraws the chart. */
function HoverCard({ ref }: { ref: React.Ref<CardHandle> }) {
  const [at, setAt] = useState<{ bar: StayBar; x: number; y: number; above: boolean } | null>(null);
  useImperativeHandle(ref, () => ({
    show: (bar, box) => {
      const above = box.bottom + 150 > window.innerHeight;
      setAt({ bar, above, x: Math.max(12, Math.min(box.left, window.innerWidth - 276)), y: above ? box.top - 8 : box.bottom + 8 });
    },
    hide: () => setAt((now) => (now ? null : now)),
  }), []);
  if (!at) return null;
  const { bar } = at;
  return (
    <div aria-hidden className={cn("pointer-events-none fixed z-50 w-64 animate-in rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-xl duration-150 fade-in-0", at.above && "-translate-y-full")} style={{ left: at.x, top: at.y }}>
      <p className="font-semibold">{bar.guestName}</p>
      {bar.groupName && <p className="text-xs text-muted-foreground">{bar.groupName}</p>}
      <p className="mt-1.5">{weekdayDate(bar.checkIn)} to {weekdayDate(bar.checkOut)}</p>
      <p className="text-xs text-muted-foreground">{nights(daysBetween(bar.checkIn, bar.checkOut))}, {LABELS[bar.status].toLowerCase()}, {LABELS[bar.source]}</p>
      {bar.duePaise > 0 && <p className="mt-1.5 font-medium text-primary">{money(bar.duePaise)} due</p>}
      {bar.roomLocked && <p className="mt-1.5 flex items-center gap-1.5 text-xs"><Lock className="size-3" />Guest asked for this room</p>}
    </div>
  );
}

type Ask = { change: Extract<Change, { kind: "move" }>; bar: StayBar; from: RoomItem; to: RoomItem };

export function TapeChart({ calendar: saved, weekend, typeId, canBook, canMove }: { calendar: Calendar; weekend: number[]; typeId: string; canBook: boolean; canMove: boolean }) {
  const router = useRouter();
  const [optimistic, addChange] = useOptimistic(saved, applyChange);
  const [, start] = useTransition();
  const [ask, setAsk] = useState<Ask | null>(null);
  const calendar = useMemo(() => (ask ? applyChange(optimistic, ask.change) : optimistic), [optimistic, ask]);
  const { from, days, businessDate } = calendar;
  const firstBookable = Math.max(0, daysBetween(from, businessDate));

  const { items, height } = useMemo(() => {
    const list: Item[] = [];
    let top = 0;
    for (const group of calendar.groups) {
      if (typeId && group.type._id !== typeId) continue;
      list.push({ kind: "group", id: group.type._id, name: group.type.name, count: group.rooms.length, top, height: GROUP });
      top += GROUP;
      for (const room of group.rooms) {
        list.push({ kind: "room", room, typeId: group.type._id, typeName: group.type.name, top, height: ROW });
        top += ROW;
      }
    }
    return { items: list, height: top };
  }, [calendar.groups, typeId]);
  const rooms = useMemo(() => items.filter((i): i is RoomItem => i.kind === "room"), [items]);

  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const ghostText = useRef<HTMLSpanElement>(null);
  const dropRow = useRef<HTMLDivElement>(null);
  const card = useRef<CardHandle>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);

  // ---------- Rows in view ----------
  const drawAll = rooms.length <= DRAW_ALL;
  const [view, setView] = useState({ top: 0, bottom: ROW * 24 });
  useEffect(() => {
    const el = scroller.current;
    if (!el || drawAll) return;
    const measure = () => {
      // Steps of four rows, so a scroll draws again only now and then.
      const step = ROW * 4;
      const top = Math.floor(el.scrollTop / step) * step - step;
      const bottom = Math.ceil((el.scrollTop + el.clientHeight) / step) * step + step;
      setView((v) => (v.top === top && v.bottom === bottom ? v : { top, bottom }));
    };
    const size = new ResizeObserver(measure);
    size.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      size.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [drawAll]);
  const drawn = drawAll ? items : items.filter((i) => i.top + i.height > view.top && i.top < view.bottom);

  // ---------- Saving ----------
  function save(change: Change, call: () => Promise<Result>, done: string, undo?: { change: Change; call: () => Promise<Result> }) {
    start(async () => {
      addChange(change);
      const result = await guard(call);
      if (!result.success) return void toast.error(result.message ?? "That did not work. It has been put back.");
      toast.success(done, undo && { action: { label: "Undo", onClick: () => save(undo.change, undo.call, "Put back") } });
    });
  }

  const move = (bar: StayBar, origin: RoomItem, target: RoomItem, reprice: boolean) => {
    const change = { kind: "move" as const, id: bar.id, from: origin.room._id, to: target.room._id };
    save(change, () => moveStay(bar.id, { room: target.room._id, reprice }), `${bar.guestName} moved to ${target.room.number}`, reprice ? undefined : {
      change: { ...change, from: change.to, to: change.from },
      call: () => moveStay(bar.id, { room: origin.room._id, reprice: false }),
    });
  };

  const setDates = (bar: StayBar, checkIn: Day, checkOut: Day) => {
    const send = (a: Day, b: Day) => () => changeDates(bar.id, bar.status === "booked" ? { checkIn: a, checkOut: b } : { checkOut: b });
    save({ kind: "dates", id: bar.id, checkIn, checkOut }, send(checkIn, checkOut), `${bar.guestName}: ${shortDate(checkIn)} to ${shortDate(checkOut)}, ${nights(daysBetween(checkIn, checkOut))}`, {
      change: { kind: "dates", id: bar.id, checkIn: bar.checkIn, checkOut: bar.checkOut },
      call: send(bar.checkIn, bar.checkOut),
    });
  };

  const book = (room: ChartRoom, first: number, end: number) => {
    if (canBook && first >= firstBookable) router.push(`/reservations/new?room=${room._id}&checkIn=${addDays(from, first)}&checkOut=${addDays(from, Math.max(first + 1, end))}`);
  };

  // ---------- Dragging. Everything here writes to the DOM directly; React draws once, on release. ----------
  const roomAt = (y: number) => rooms.find((r) => y >= r.top && y < r.top + r.height);

  const paint = () => {
    const d = drag.current;
    const box = scroller.current?.getBoundingClientRect();
    if (!d || !box || !body.current || !ghost.current || !ghostText.current || !dropRow.current) return;
    if (d.moved) {
      const el = scroller.current!;
      if (d.mode === "move") el.scrollTop += d.y > box.bottom - 40 ? 10 : d.y < box.top + 90 ? -10 : 0;
      else el.scrollLeft += d.x > box.right - 40 ? 10 : d.x < box.left + LABEL + 24 ? -10 : 0;
      const area = body.current.getBoundingClientRect();
      const g = ghost.current;
      g.hidden = false;
      if (d.mode === "move") {
        const y = Math.max(0, Math.min(area.height - ROW, d.y - area.top - d.grab));
        g.style.transform = `translate3d(0, ${y}px, 0)`;
        const target = roomAt(d.y - area.top);
        if (target && target !== d.drop?.item) {
          const bar = d.bar!;
          const taken = target.room._id !== d.item.room._id && clash(target.room, movingFrom(bar, businessDate), endOf(bar), bar.id);
          d.drop = { item: target, ok: !taken };
          dropRow.current.hidden = false;
          dropRow.current.style.transform = `translate3d(0, ${target.top}px, 0)`;
          dropRow.current.toggleAttribute("data-bad", Boolean(taken));
          g.toggleAttribute("data-bad", Boolean(taken));
          ghostText.current.textContent = `${bar.guestName}, ${target.room.number}${taken ? " is taken" : target.typeId !== d.item.typeId ? `, ${target.typeName}` : ""}`;
        }
      } else {
        const day = Math.max(0, Math.min(days - 1, Math.floor((d.x - area.left - LABEL) / d.col)));
        let [a, b] = [d.from, d.to];
        if (d.mode === "end") b = Math.max(d.anchor, day);
        else if (d.mode === "start") a = Math.min(d.anchor, Math.max(firstBookable, day));
        else b = Math.max(a + 1, day);
        if (a !== d.from || b !== d.to || !ghostText.current.textContent) {
          d.from = a;
          d.to = b;
          const [checkIn, checkOut] = d.bar ? [d.mode === "start" ? addDays(from, a) : d.bar.checkIn, d.mode === "end" ? addDays(from, b) : d.bar.checkOut] : [addDays(from, a), addDays(from, b)];
          d.ok = !clash(d.item.room, addDays(from, a), addDays(from, b), d.bar?.id);
          g.toggleAttribute("data-bad", !d.ok);
          const cut = d.bar && span(d.bar, from, days).cut;
          g.style.left = `${LABEL + d.col * (cut ? 0 : a + 0.5)}px`;
          g.style.width = `${d.col * (Math.min(days, b + 0.5) - (cut ? 0 : a + 0.5))}px`;
          ghostText.current.textContent = `${d.mode === "start" ? `From ${shortDate(checkIn)}` : `To ${shortDate(checkOut)}`}, ${nights(daysBetween(checkIn, checkOut))}`;
        }
      }
    }
    d.frame = requestAnimationFrame(paint);
  };

  const finish = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    window.removeEventListener("keydown", onEscape);
    if (body.current?.hasPointerCapture(d.pointer)) body.current.releasePointerCapture(d.pointer);
    d.el?.removeAttribute("data-dragging");
    for (const el of [ghost.current, dropRow.current]) if (el) el.hidden = true;
    if (d.moved) {
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false));
    }
    if (!commit) return;
    if (d.mode === "new") {
      if (!d.moved) book(d.item.room, d.anchor, d.anchor + 1);
      else if (d.ok) book(d.item.room, d.from, d.to);
      else toast.error(`Room ${d.item.room.number} is not free on all of those nights.`);
      return;
    }
    if (!d.moved || !d.bar) return;
    if (d.mode === "move") {
      if (!d.drop || d.drop.item.room._id === d.item.room._id) return;
      if (!d.drop.ok) return void toast.error(`Room ${d.drop.item.room.number} is taken on those nights.`);
      if (d.drop.item.typeId !== d.item.typeId || d.bar.roomLocked) setAsk({ change: { kind: "move", id: d.bar.id, from: d.item.room._id, to: d.drop.item.room._id }, bar: d.bar, from: d.item, to: d.drop.item });
      else move(d.bar, d.item, d.drop.item, false);
      return;
    }
    if (!d.ok) return void toast.error(`Room ${d.item.room.number} is taken on those nights. Move the stay first.`);
    const checkIn = d.mode === "start" ? addDays(from, d.from) : d.bar.checkIn;
    const checkOut = d.mode === "end" ? addDays(from, d.to) : d.bar.checkOut;
    if (checkIn !== d.bar.checkIn || checkOut !== d.bar.checkOut) setDates(d.bar, checkIn, checkOut);
  };
  const [onEscape] = useState(() => (e: KeyboardEvent) => e.key === "Escape" && cancelRef.current());
  const cancelRef = useRef(() => {});
  useEffect(() => {
    cancelRef.current = () => finish(false);
  });
  useEffect(() => () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
    clearTimeout(hoverTimer.current);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.pointerType === "touch" || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-label], [data-block]")) return;
    const item = rooms.find((r) => r.room._id === target.closest<HTMLElement>("[data-row]")?.dataset.row);
    if (!item || !body.current) return;
    const area = body.current.getBoundingClientRect();
    const col = (area.width - LABEL) / days;
    const el = target.closest<HTMLElement>("[data-bar]") ?? undefined;
    const bar = el && item.room.bars.find((b): b is StayBar => b.kind === "stay" && b.id === el.dataset.bar);
    const day = Math.floor((e.clientX - area.left - LABEL) / col);
    if (bar ? !canMove || bar.status === "checked_out" : !canBook || day < firstBookable) return;

    const at = bar ? daysBetween(from, bar.start) : day;
    const end = bar ? at + bar.nights : day + 1;
    const edge = target.closest<HTMLElement>("[data-edge]")?.dataset.edge as "start" | "end" | undefined;
    const mode = bar ? (edge ?? "move") : "new";
    // The furthest an edge may go: one night stays, and a guest in house cannot leave before today.
    const anchor = mode === "end" ? Math.max(at + 1, bar!.status === "in_house" ? firstBookable : 0) : mode === "start" ? end - 1 : day;
    card.current?.hide();
    clearTimeout(hoverTimer.current);
    drag.current = { mode, pointer: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, grab: e.clientY - area.top - item.top, col, item, bar, el, anchor, moved: false, frame: 0, from: at, to: end, ok: true };
    window.addEventListener("keydown", onEscape);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    if (!e.buttons) return finish(false);
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.moved || Math.hypot(d.x - d.startX, d.y - d.startY) < 5) return;
    d.moved = true;
    body.current!.setPointerCapture(d.pointer);
    d.el?.setAttribute("data-dragging", "");
    const g = ghost.current!;
    const cut = d.bar && span(d.bar, from, days);
    g.removeAttribute("data-bad");
    g.style.transform = `translate3d(0, ${d.item.top}px, 0)`;
    g.style.left = `${LABEL + d.col * (cut ? cut.left : d.from + 0.5)}px`;
    g.style.width = `${d.col * (cut ? cut.right - cut.left : 1)}px`;
    ghostText.current!.textContent = "";
    d.frame = requestAnimationFrame(paint);
  };

  const onPointerOver = (e: React.PointerEvent) => {
    clearTimeout(hoverTimer.current);
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-bar]");
    if (e.pointerType !== "mouse" || drag.current || !el) return card.current?.hide();
    const row = el.closest<HTMLElement>("[data-row]")?.dataset.row;
    const bar = rooms.find((r) => r.room._id === row)?.room.bars.find((b): b is StayBar => b.kind === "stay" && b.id === el.dataset.bar);
    if (bar) hoverTimer.current = setTimeout(() => el.isConnected && card.current?.show(bar, el.getBoundingClientRect()), 350);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (swallowClick.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // A finger scrolls the chart, so it books with a tap instead of a drag.
    const target = e.target as HTMLElement;
    if ((e.nativeEvent as PointerEvent).pointerType !== "touch" || target.closest("[data-bar], [data-block], [data-label]")) return;
    const item = rooms.find((r) => r.room._id === target.closest<HTMLElement>("[data-row]")?.dataset.row);
    if (!item || !body.current) return;
    const area = body.current.getBoundingClientRect();
    const day = Math.floor((e.clientX - area.left - LABEL) / ((area.width - LABEL) / days));
    book(item.room, day, day + 1);
  };

  // ---------- Keyboard ----------
  const [cursor, setCursor] = useState({ row: 0, day: firstBookable });
  const [focused, setFocused] = useState(false);
  const at = rooms[Math.min(cursor.row, rooms.length - 1)];
  const cursorDay = addDays(from, Math.min(cursor.day, days - 1));
  const under = at?.room.bars.find((b) => b.start <= cursorDay && endOf(b) > cursorDay) ?? at?.room.bars.find((b) => endOf(b) === cursorDay);
  const spoken = at && `Room ${at.room.number}, ${weekdayDate(cursorDay)}, ${!under ? "free" : under.kind === "block" ? `blocked, ${under.reason}` : barText(under)}`;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!at || e.target !== scroller.current) return;
    const jump: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-8, 0], PageDown: [8, 0], Home: [0, -days], End: [0, days] };
    if (e.key === "Enter") {
      e.preventDefault();
      if (under?.kind === "stay") router.push(`/stays/${under.id}`);
      else if (!under) book(at.room, cursor.day, cursor.day + 1);
      return;
    }
    if (!jump[e.key]) return;
    e.preventDefault();
    const row = Math.max(0, Math.min(rooms.length - 1, cursor.row + jump[e.key][0]));
    const day = Math.max(0, Math.min(days - 1, cursor.day + jump[e.key][1]));
    setCursor({ row, day });
    const el = scroller.current!;
    const { top } = rooms[row];
    const head = 56;
    if (top < el.scrollTop) el.scrollTop = Math.max(0, top - GROUP);
    else if (top + ROW + head > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW + head - el.clientHeight + 4;
    const col = (body.current!.offsetWidth - LABEL) / days;
    if (day * col < el.scrollLeft) el.scrollLeft = day * col;
    else if (LABEL + (day + 1) * col > el.scrollLeft + el.clientWidth) el.scrollLeft = LABEL + (day + 1) * col - el.clientWidth;
  };

  const frame = { "--col": `max(44px, calc((100cqw - ${LABEL}px) / ${days}))`, width: `calc(${LABEL}px + var(--col) * ${days})` } as React.CSSProperties;

  return (
    <>
      <div
        ref={scroller}
        tabIndex={0}
        role="application"
        aria-roledescription="Room calendar"
        aria-label="Rooms by day. Arrow keys move, Enter opens a stay or books a free night."
        onKeyDown={onKeyDown}
        onFocus={(e) => e.target === e.currentTarget && setFocused(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
        onScroll={() => card.current?.hide()}
        className="@container relative h-[calc(100dvh-15.5rem)] min-h-96 overflow-auto overscroll-contain rounded-xl border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div style={frame}>
          <div className="sticky top-0 z-20 grid h-14 border-b bg-card" style={{ gridTemplateColumns: `${LABEL}px repeat(${days}, var(--col))` }}>
            <div className="sticky left-0 z-30 flex items-end border-r bg-card px-2 pb-1.5 text-xs text-muted-foreground">{rooms.length} rooms</div>
            {calendar.summary.map((day, i) => {
              const today = day.date === businessDate;
              return (
                <div key={day.date} title={`${weekdayDate(day.date)}: ${day.sold} sold, ${day.blocked} blocked, ${day.free} free`} className={cn("flex flex-col items-center justify-center border-r text-[0.7rem] leading-tight text-muted-foreground last:border-r-0", today && "bg-accent text-accent-foreground")}>
                  <span>{today ? "Today" : weekdayDate(day.date).split(",")[0].slice(0, 3)}</span>
                  <span className={cn("text-sm font-semibold text-foreground tabular-nums", today && "text-accent-foreground")}>{i === 0 || day.date.endsWith("-01") ? shortDate(day.date) : Number(day.date.slice(8))}</span>
                  <span className={cn("tabular-nums", day.free === 0 && "font-semibold text-primary")}>{day.free === 0 ? "Full" : `${day.free} free`}</span>
                </div>
              );
            })}
          </div>

          <div ref={body} className="relative select-none" style={{ height }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} onPointerOver={onPointerOver} onPointerLeave={() => { clearTimeout(hoverTimer.current); card.current?.hide(); }} onClickCapture={onClickCapture}>
            {calendar.summary.map((day, i) => (
              <div key={day.date} aria-hidden className={cn("pointer-events-none absolute inset-y-0 border-r border-border/70", weekend.includes(weekdayOf(day.date)) && "bg-muted", day.date === businessDate && "bg-accent/60", i < firstBookable && "opacity-60")} style={{ left: left(i), width: "var(--col)" }} />
            ))}
            {drawn.map((item, i) =>
              item.kind === "group" ? (
                <div key={item.id} className="absolute inset-x-0 border-b bg-secondary" style={{ top: item.top, height: GROUP }}>
                  <span className="sticky left-0 inline-flex h-full items-center gap-2 px-2.5 text-xs font-semibold">{item.name}<span className="font-normal text-muted-foreground">{item.count}</span></span>
                </div>
              ) : (
                <Row key={item.room._id} room={item.room} typeName={item.typeName} top={item.top} from={from} days={days} movable={canMove} last={i === drawn.length - 1} />
              ),
            )}
            {focused && at && <div aria-hidden className="pointer-events-none absolute z-[4] rounded-md ring-2 ring-ring ring-inset" style={{ top: at.top, height: ROW, left: left(Math.min(cursor.day, days - 1)), width: "var(--col)" }} />}
            <div ref={dropRow} hidden aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[4] border-y-2 border-ready bg-ready/12 data-bad:border-danger data-bad:bg-danger/12" style={{ height: ROW }} />
            <div ref={ghost} hidden aria-hidden className="pointer-events-none absolute top-0 left-0 z-[5] will-change-transform" style={{ height: ROW, paddingBlock: BAR_TOP }}>
              <div className="flex h-full items-center rounded-md border-2 border-ready bg-[color-mix(in_oklab,var(--ready)_20%,var(--card))] px-2 text-xs font-semibold shadow-lg in-data-bad:border-danger in-data-bad:bg-[color-mix(in_oklab,var(--danger)_18%,var(--card))]">
                <span ref={ghostText} className="rounded whitespace-nowrap" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <p aria-live="polite" className="sr-only">{focused ? spoken : ""}</p>
      <HoverCard ref={card} />

      <ResponsiveDialog
        open={Boolean(ask)}
        onOpenChange={(open) => !open && setAsk(null)}
        title={ask ? `Move ${ask.bar.guestName} to ${ask.to.room.number}?` : ""}
        description={ask ? [ask.bar.roomLocked && `The guest asked for room ${ask.from.room.number}.`, ask.from.typeId !== ask.to.typeId && `This changes the room from ${ask.from.typeName} to ${ask.to.typeName}. Choose what to charge for the nights not billed yet.`].filter(Boolean).join(" ") : ""}
      >
        {ask && (
          <div className="grid gap-2 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:flex sm:justify-end">
            <Button variant="outline" size="lg" onClick={() => setAsk(null)}>Cancel</Button>
            {ask.from.typeId !== ask.to.typeId && <Button variant="outline" size="lg" onClick={() => { move(ask.bar, ask.from, ask.to, true); setAsk(null); }}>Charge {ask.to.typeName} price</Button>}
            <Button size="lg" onClick={() => { move(ask.bar, ask.from, ask.to, false); setAsk(null); }}>{ask.from.typeId !== ask.to.typeId ? "Keep the same price" : "Move"}</Button>
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
