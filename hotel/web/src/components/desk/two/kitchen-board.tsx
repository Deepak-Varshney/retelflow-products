"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { BellRing, BellOff, ChefHat } from "lucide-react";
import { toast } from "sonner";
import { cancelOrder, moveOrder } from "@/actions/orders";
import { EmptyState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { time } from "@/lib/format";
import { LABELS, type Diet, type KitchenHome, type Order, type OrderStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ReasonDialog, useNow } from "./controls";
import { guard } from "./helpers";

const NEXT: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  placed: { status: "preparing", label: "Start preparing" },
  preparing: { status: "ready", label: "Mark ready" },
  ready: { status: "delivered", label: "Delivered" },
};
const COLUMNS = ["placed", "preparing", "ready"] as const;
const EDGE = { placed: "bg-warning", preparing: "bg-cleaning", ready: "bg-ready" };

export function DietMark({ diet, className }: { diet: Diet; className?: string }) {
  return (
    <span role="img" aria-label={LABELS[diet]} title={LABELS[diet]} className={cn("grid size-4 shrink-0 place-items-center rounded-[3px] border-2", diet === "veg" ? "border-ready" : diet === "egg" ? "border-brass" : "border-danger", className)}>
      <span className={cn("size-1.5", diet === "veg" ? "rounded-full bg-ready" : diet === "egg" ? "rounded-full bg-brass" : "bg-danger [clip-path:polygon(50%_0,100%_100%,0_100%)]")} />
    </span>
  );
}

export function KitchenBoard({ home, canMove, canCancel }: { home: KitchenHome; canMove: boolean; canCancel: boolean }) {
  const now = useNow(20);
  const [, start] = useTransition();
  const [orders, move] = useOptimistic(home.orders, (list, change: { id: string; status: OrderStatus }) => list.map((o) => (o._id === change.id ? { ...o, status: change.status } : o)));
  const oldest = [...orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const advance = (order: Order) => {
    const next = NEXT[order.status];
    if (!next) return;
    start(async () => {
      move({ id: order._id, status: next.status });
      const result = await guard(() => moveOrder(order._id, next.status));
      if (!result.success) toast.error(result.message ?? "The order was not changed. Try again.");
    });
  };

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground tabular-nums">{home.doneToday}</span> delivered today</p>
        <Alarm ids={home.orders.filter((o) => o.status === "placed").map((o) => o._id)} />
      </div>
      <div className="grid items-start gap-4 md:grid-cols-3">
        {COLUMNS.map((status) => {
          const list = oldest.filter((o) => o.status === status);
          return (
            <section key={status} aria-label={LABELS[status]} className={cn("min-w-0", !list.length && "max-md:hidden")}>
              <h2 className="mb-2.5 flex items-center gap-2.5 text-lg font-semibold"><span className={cn("size-3 rounded-full", EDGE[status])} />{LABELS[status]}<span className="ml-auto grid h-7 min-w-7 place-items-center rounded-full bg-muted px-2 font-sans text-sm tabular-nums">{list.length}</span></h2>
              <ul className="grid gap-3">
                {list.map((o) => {
                  const minutes = now ? Math.max(0, Math.floor((now - Date.parse(o.status === "ready" && o.readyAt ? o.readyAt : o.createdAt)) / 60_000)) : null;
                  const next = NEXT[o.status];
                  return (
                    <li key={o._id} className="overflow-hidden rounded-xl border bg-card animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
                      <div className={cn("h-1.5", EDGE[status])} />
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0"><p className="font-display text-3xl leading-none font-semibold">{o.roomNumber}</p><p className="mt-1.5 truncate text-sm text-muted-foreground">{o.number}, {LABELS[o.type]}{o.source === "guest" && ", ordered by guest"}</p></div>
                          <div className="shrink-0 text-right"><p className={cn("text-xl leading-none font-semibold tabular-nums", minutes !== null && minutes >= 20 && "text-destructive")}>{minutes === null ? time(o.createdAt) : `${minutes} min`}</p><p className="mt-1.5 text-xs text-muted-foreground">{o.status === "ready" ? "waiting" : `since ${time(o.createdAt)}`}</p></div>
                        </div>
                        <ul className="mt-3 grid gap-2 border-t pt-3">
                          {o.items.map((item, i) => (
                            <li key={`${item.menuItem}-${i}`} className="flex items-start gap-2.5 text-lg leading-snug"><span className="w-7 shrink-0 font-semibold tabular-nums">{item.qty}x</span><span className="min-w-0 flex-1">{item.name}{item.note && <span className="block text-base font-medium text-warning">{item.note}</span>}</span><DietMark diet={item.diet} className="mt-1" /></li>
                          ))}
                        </ul>
                        {o.note && <p className="mt-3 rounded-lg bg-warning/14 px-3 py-2 text-base font-medium text-warning">{o.note}</p>}
                        <div className="mt-4 flex gap-2">
                          {canMove && next && <Button size="lg" className="h-14 flex-1 text-base font-semibold" onClick={() => advance(o)}>{next.label}</Button>}
                          {canCancel && <ReasonDialog trigger={<Button variant="ghost" size="lg" className="h-14 px-4">Cancel</Button>} title={`Cancel ${o.number}?`} text={`For room ${o.roomNumber}. Nothing is added to the bill.`} submitLabel="Cancel order" successMessage="Order cancelled" placeholder="Item not available" action={(reason) => cancelOrder(o._id, reason)} />}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!list.length && <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">None</p>}
            </section>
          );
        })}
      </div>
      {!orders.some((o) => NEXT[o.status]) && <div className="rounded-xl border bg-card md:mt-4"><EmptyState icon={ChefHat} title="No orders waiting" text="New orders appear here by themselves." /></div>}
    </>
  );
}

/** Rings for new orders and keeps a wall tablet awake. The browser needs one tap before it may play sound. */
function Alarm({ ids }: { ids: string[] }) {
  const [on, setOn] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const key = ids.join();

  const ring = () => {
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.22, 0.44].forEach((at) => {
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.2);
      tone.connect(gain).connect(ctx.destination);
      tone.start(ctx.currentTime + at);
      tone.stop(ctx.currentTime + at + 0.2);
    });
  };

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (on && seen.current && list.some((id) => !seen.current!.has(id))) ring();
    seen.current = new Set(list);
  }, [key, on]);

  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then((l) => (stopped ? void l.release() : void (lock = l)), () => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [on]);

  useEffect(() => () => void audio.current?.close(), []);

  return (
    <Button
      variant="outline"
      aria-pressed={on}
      onClick={() => {
        audio.current ??= new AudioContext();
        void audio.current.resume();
        if (!on) ring();
        setOn(!on);
      }}
    >
      {on ? <BellRing /> : <BellOff />}{on ? "Bell on, screen stays awake" : "Turn on the bell"}
    </Button>
  );
}
