"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { setRateCells } from "@/actions/rates";
import { Button } from "@/components/ui/button";
import { addDays, money, shortDate, toPaise } from "@/lib/format";
import type { RateCalendar } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AmountInput } from "./controls";
import { guard, nights, WEEKDAYS, weekdayOf } from "./helpers";

type Spot = { row: number; col: number };

const navClass = "press grid size-11 place-items-center rounded-lg border bg-card hover:bg-muted lg:size-9";

/** Works like a sheet: drag or Shift+arrows to select, type a price, Enter to save. */
export function RateGrid({ calendar, editable, today, weekendDays }: { calendar: RateCalendar; editable: boolean; today: string; weekendDays: number[] }) {
  const [rows, paint] = useOptimistic(calendar.rows, (now, change: { types: string[]; dates: string[]; pricePaise: number | null }) =>
    now.map((r) => (change.types.includes(r.type._id) ? { ...r, cells: r.cells.map((c) => (change.dates.includes(c.date) && change.pricePaise !== null ? { ...c, pricePaise: change.pricePaise } : c)) } : r)),
  );
  const [from, setFrom] = useState<Spot | null>(null);
  const [to, setTo] = useState<Spot | null>(null);
  const [price, setPrice] = useState("");
  const [pending, start] = useTransition();
  const grid = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLDivElement>(null);
  const pointer = useRef("mouse");

  const dates = calendar.rows[0]?.cells.map((c) => c.date) ?? [];
  const first = Math.max(0, dates.findIndex((d) => d >= today));
  const last = dates.length - 1;
  const usable = editable && dates.some((d) => d >= today);
  const box = from && to && { top: Math.min(from.row, to.row), bottom: Math.max(from.row, to.row), left: Math.min(from.col, to.col), right: Math.max(from.col, to.col) };
  const inside = (row: number, col: number) => Boolean(box && row >= box.top && row <= box.bottom && col >= box.left && col <= box.right);
  const types = box ? rows.slice(box.top, box.bottom + 1).map((r) => r.type) : [];
  const chosen = box ? dates.slice(box.left, box.right + 1) : [];

  const pick = (a: Spot, b: Spot = a) => {
    setFrom(a);
    setTo(b);
  };
  const clear = () => {
    setFrom(null);
    setTo(null);
    setPrice("");
  };
  const focusCell = (spot: Spot) => grid.current?.querySelector<HTMLElement>(`[data-cell="${spot.row}-${spot.col}"]`)?.focus();

  const apply = (value: string | null) => {
    const pricePaise = value === null ? null : toPaise(value);
    if (!types.length || pending) return;
    if (value !== null && !pricePaise) return void toast.error("Enter a price such as 3200.");
    start(async () => {
      paint({ types: types.map((t) => t._id), dates: chosen, pricePaise });
      const result = await guard(() => setRateCells(types, chosen, pricePaise));
      if (!result.success) return void toast.error(result.message ?? "The price was not saved. Try again.");
      toast.success(pricePaise === null ? "Back to the normal price" : `${money(pricePaise)} saved for ${nights(chosen.length)}`);
      setPrice("");
    });
    if (to) focusCell(to);
  };

  const onKey = (event: React.KeyboardEvent, spot: Spot) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (step) {
      event.preventDefault();
      const next = { row: Math.max(0, Math.min(rows.length - 1, spot.row + step[0])), col: Math.max(first, Math.min(last, spot.col + step[1])) };
      pick(event.shiftKey && from ? from : next, next);
      focusCell(next);
    } else if (/^\d$/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      setPrice(event.key);
      input.current?.querySelector("input")?.focus();
    } else if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      input.current?.querySelector("input")?.focus();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      apply(null);
    } else if (event.key === "Escape") clear();
  };

  const tap = (spot: Spot) => {
    if (pointer.current === "mouse") return;
    const single = from && to && from.row === to.row && from.col === to.col;
    if (single && (from.row !== spot.row || from.col !== spot.col)) pick(from, spot);
    else pick(spot);
  };

  const home = from ?? { row: 0, col: first };

  return (
    <div className="pb-40 lg:pb-0">
      <div className="mb-3 flex items-center gap-2">
        <Link href={`/rates?from=${addDays(calendar.from, -calendar.days)}&days=${calendar.days}`} scroll={false} aria-label="Earlier dates" className={navClass}><ChevronLeft className="size-4" /></Link>
        <p className="min-w-40 text-center text-sm font-medium">{shortDate(calendar.from)} to {shortDate(addDays(calendar.from, calendar.days - 1))}</p>
        <Link href={`/rates?from=${addDays(calendar.from, calendar.days)}&days=${calendar.days}`} scroll={false} aria-label="Later dates" className={navClass}><ChevronRight className="size-4" /></Link>
        {calendar.from !== today && <Button variant="ghost" nativeButton={false} render={<Link href={`/rates?days=${calendar.days}`} scroll={false} />}>Today</Button>}
        {usable && <p className="ml-auto hidden text-sm text-muted-foreground lg:block">Drag across cells, type a price, press Enter.</p>}
      </div>

      <div ref={grid} role="grid" aria-label="Room prices by date" aria-multiselectable aria-readonly={!usable} className={cn("overflow-x-auto rounded-xl border bg-card select-none", pending && "opacity-80")}>
        <div role="row" className="flex w-max min-w-full border-b bg-muted">
          <div role="columnheader" className="sticky left-0 z-10 w-28 shrink-0 border-r bg-muted px-3 py-2 text-xs text-muted-foreground lg:w-40">Room type</div>
          {dates.map((d, col) => {
            const weekend = weekendDays.includes(weekdayOf(d));
            const old = d < today;
            return (
              <button key={d} type="button" role="columnheader" tabIndex={-1} disabled={!usable || old} onClick={() => pick({ row: 0, col }, { row: rows.length - 1, col })} title={usable && !old ? `Select ${shortDate(d)} for every type` : undefined} className={cn("w-[4.75rem] flex-1 border-r px-1 py-2 text-center text-xs last:border-r-0 enabled:cursor-pointer enabled:hover:bg-accent", weekend ? "font-semibold text-brand" : "text-muted-foreground", old && "opacity-50")}>
                <span className="block">{WEEKDAYS[weekdayOf(d)]}</span><span className="block text-sm text-foreground">{shortDate(d)}</span>
              </button>
            );
          })}
        </div>
        {rows.map((r, row) => (
          <div key={r.type._id} role="row" className="flex w-max min-w-full border-b last:border-b-0">
            <button type="button" role="rowheader" tabIndex={-1} disabled={!usable} onClick={() => pick({ row, col: first }, { row, col: last })} className="sticky left-0 z-10 w-28 shrink-0 border-r bg-card px-3 py-2 text-left text-sm font-medium enabled:cursor-pointer enabled:hover:bg-accent lg:w-40">{r.type.name}<span className="block text-xs font-normal text-muted-foreground">{r.total} rooms</span></button>
            {r.cells.map((c, col) => {
              const old = c.date < today;
              const on = inside(row, col);
              return (
                <div
                  key={c.date}
                  role="gridcell"
                  data-cell={`${row}-${col}`}
                  tabIndex={usable && !old && home.row === row && home.col === col ? 0 : -1}
                  aria-selected={on}
                  aria-disabled={old}
                  aria-label={`${r.type.name}, ${shortDate(c.date)}, ${money(c.pricePaise)}, ${c.free} free${c.ruleName ? `, ${c.ruleName}` : ""}`}
                  title={c.ruleName ?? undefined}
                  onPointerDown={(e) => {
                    pointer.current = e.pointerType;
                    if (!usable || old || e.pointerType !== "mouse" || e.button) return;
                    pick(e.shiftKey && from ? from : { row, col }, { row, col });
                  }}
                  onPointerEnter={(e) => { if (usable && !old && from && e.pointerType === "mouse" && e.buttons === 1) setTo({ row, col }); }}
                  onClick={() => { if (usable && !old) tap({ row, col }); }}
                  onFocus={() => { if (usable && !old && !from) pick({ row, col }); }}
                  onKeyDown={(e) => { if (usable && !old) onKey(e, { row, col }); }}
                  className={cn(
                    "relative w-[4.75rem] flex-1 border-r px-1 py-2 text-center outline-none last:border-r-0 focus-visible:z-[1] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    usable && !old && "cursor-cell",
                    weekendDays.includes(weekdayOf(c.date)) && "bg-muted/50",
                    old && "opacity-45",
                    on && "bg-accent text-accent-foreground shadow-[inset_0_0_0_1px_var(--primary)]",
                  )}
                >
                  {c.ruleId && <span aria-hidden className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-brass" />}
                  <span className="block text-sm font-semibold tabular-nums">{Math.round(c.pricePaise / 100).toLocaleString("en-IN")}</span>
                  <span className={cn("block text-[0.7rem]", c.free === 0 ? "text-destructive" : "text-muted-foreground")}>{c.free === 0 ? "Full" : `${c.free} free`}{c.minNights > 1 && `, ${c.minNights}n`}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-brass" />Changed by a season, a rule or by hand</span><span>2n: at least 2 nights</span><span>Prices are for a night, before meals and tax. Bookings already made keep their price.</span></p>

      {usable && box && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply(price);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            setPrice("");
            if (to) focusCell(to);
          }}
          className="fixed inset-x-3 bottom-[calc(5.35rem+env(safe-area-inset-bottom))] z-30 rounded-2xl border bg-card p-3 shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-200 lg:sticky lg:inset-x-auto lg:bottom-4 lg:mt-4 lg:flex lg:items-center lg:gap-3"
        >
          <p className="mb-2 min-w-0 flex-1 pr-9 text-sm lg:mb-0 lg:pr-0"><span className="font-medium">{types.length === rows.length && rows.length > 1 ? "All room types" : types.map((t) => t.name).join(", ")}</span><span className="block text-muted-foreground">{shortDate(chosen[0])}{chosen.length > 1 && ` to ${shortDate(chosen[chosen.length - 1])}`}, {nights(chosen.length)}</span></p>
          <div className="flex flex-wrap gap-2">
            <div ref={input} className="min-w-28 flex-1 lg:w-36 lg:flex-none"><AmountInput id="price" aria-label="New price for a night" placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            <Button type="submit" size="lg" disabled={pending || !price}>{pending ? "Saving" : "Apply"}</Button>
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => apply(null)}>Normal price</Button>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Clear selection" onClick={clear} className="absolute top-1 right-1 lg:static"><X /></Button>
        </form>
      )}
    </div>
  );
}
