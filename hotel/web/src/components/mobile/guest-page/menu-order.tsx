"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronLeft, Minus, Plus, ShoppingBasket, Utensils } from "lucide-react";
import { toast } from "sonner";
import { placeGuestOrder } from "@/actions/guest-page";
import { EmptyState, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import { LABELS, type Diet, type GuestMenu, type MenuItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newKey } from "../helpers";

const DIET: Record<Diet, string> = { veg: "border-ready text-ready", egg: "border-brass-text text-brass-text", non_veg: "border-danger text-danger" };

const DietMark = ({ diet }: { diet: Diet }) => (
  <span role="img" aria-label={LABELS[diet]} title={LABELS[diet]} className={cn("grid size-4 shrink-0 place-items-center rounded-[3px] border-[1.5px]", DIET[diet])}><span className={cn("size-1.5 bg-current", diet === "non_veg" ? "[clip-path:polygon(50%_0,100%_100%,0_100%)]" : "rounded-full")} /></span>
);

function Stepper({ item, qty, onChange }: { item: MenuItem; qty: number; onChange: (qty: number) => void }) {
  if (!qty) return <button type="button" onClick={() => onChange(1)} aria-label={`Add ${item.name}`} className="press flex h-11 min-w-[6.25rem] cursor-pointer items-center justify-center gap-1 rounded-xl border border-primary/40 bg-accent text-sm font-semibold text-accent-foreground"><Plus className="size-4" />Add</button>;
  return (
    <div className="flex h-11 min-w-[6.25rem] items-center justify-between rounded-xl bg-primary text-primary-foreground">
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={`One less ${item.name}`} className="press grid size-11 cursor-pointer place-items-center"><Minus className="size-4" /></button>
      <span className="font-semibold tabular-nums" aria-live="polite">{qty}</span>
      <button type="button" onClick={() => onChange(Math.min(20, qty + 1))} aria-label={`One more ${item.name}`} className="press grid size-11 cursor-pointer place-items-center"><Plus className="size-4" /></button>
    </div>
  );
}

export function MenuOrder({ token, menu, canOrder, roomNumber }: { token: string; menu: GuestMenu; canOrder: boolean; roomNumber: string | null }) {
  const router = useRouter();
  const [veg, setVeg] = useState(false);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  // One key per basket, so a repeated tap on a slow line cannot order twice.
  const [clientKey, setClientKey] = useState("");
  const [pending, start] = useTransition();

  const items = menu.categories.flatMap((c) => c.items);
  const chosen = items.filter((i) => basket[i._id] && i.available);
  const count = chosen.reduce((sum, i) => sum + basket[i._id], 0);
  const total = chosen.reduce((sum, i) => sum + basket[i._id] * i.pricePaise, 0);
  const groups = menu.categories.map((c, i) => ({ ...c, id: `c${i}`, items: c.items.filter((item) => !veg || item.diet === "veg") })).filter((c) => c.items.length);

  const set = (id: string, qty: number) => {
    setBasket((b) => ({ ...b, [id]: qty }));
    setClientKey("");
    if (!qty && count === basket[id]) setOpen(false);
  };
  const send = () => {
    const key = clientKey || newKey();
    setClientKey(key);
    setError("");
    start(async () => {
      const result = await placeGuestOrder(token, { clientKey: key, items: chosen.map((i) => ({ menuItem: i._id, qty: basket[i._id] })), note }).catch(() => ({ success: false, message: "No connection. Try again. You will not be charged twice." }));
      if (!result.success) return setError(result.message ?? "Could not send the order. Try again.");
      toast.success("Order sent to the kitchen");
      router.push(`/g/${token}#food`);
    });
  };

  return (
    <div className="mx-auto max-w-2xl pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <header className="glass sticky top-0 z-20 border-b pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center gap-1 pr-4 pl-1.5">
          <Link href={`/g/${token}`} aria-label="Back to your stay" className="press grid size-11 place-items-center rounded-full"><ChevronLeft className="size-5" /></Link>
          <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">Menu</h1>
          <button type="button" role="switch" aria-checked={veg} onClick={() => setVeg(!veg)} className={cn("press flex h-11 cursor-pointer items-center gap-2 rounded-full border bg-card px-4 text-sm", veg && "border-ready font-medium text-ready")}><DietMark diet="veg" />Veg only</button>
        </div>
        {groups.length > 1 && <nav aria-label="Menu sections" className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-2.5">{groups.map((c) => <a key={c.id} href={`#${c.id}`} className="press flex h-11 shrink-0 items-center rounded-full bg-card px-4 text-sm font-medium shadow-[inset_0_0_0_1px_var(--border)]">{c.name}</a>)}</nav>}
      </header>

      {!canOrder && <p className="mx-4 mt-4 rounded-xl bg-brass-soft p-3.5 text-sm">You can order from here once you have checked in and the kitchen is taking orders.</p>}
      {groups.map((c) => (
        <section key={c.id} id={c.id} className="scroll-mt-32 px-4 pt-6">
          <h2 className="mb-1 text-xl font-semibold">{c.name}</h2>
          <ul className="divide-y">
            {c.items.map((item) => (
              <li key={item._id} className={cn("flex items-center gap-4 py-3.5", !item.available && "opacity-55")}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-start gap-2 leading-snug font-medium"><span className="mt-[0.2rem]"><DietMark diet={item.diet} /></span>{item.name}</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{money(item.pricePaise)}</p>
                  {item.description && <p className="mt-0.5 text-sm text-muted-foreground">{item.description}</p>}
                </div>
                {!item.available ? <span className="shrink-0 text-sm text-muted-foreground">Not today</span> : canOrder && <Stepper item={item} qty={basket[item._id] ?? 0} onChange={(qty) => set(item._id, qty)} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups.length && <EmptyState icon={Utensils} title={veg && items.length ? "No veg dishes on the menu" : "The menu is empty today"} text="Please call the front desk to order." />}

      {count > 0 && (
        <button type="button" onClick={() => { setError(""); setOpen(true); }} className="spring-in fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex h-16 max-w-xl cursor-pointer items-center gap-3 rounded-2xl bg-primary px-5 text-primary-foreground shadow-[0_14px_34px_-14px_rgb(0_0_0/0.6)]">
          <ShoppingBasket className="size-5" /><span className="font-medium">{count} item{count === 1 ? "" : "s"}</span><span className="ml-auto text-lg font-semibold tabular-nums">{money(total)}</span>
        </button>
      )}
      <ResponsiveDialog open={open} onOpenChange={setOpen} title={roomNumber ? `Your order for room ${roomNumber}` : "Your order"}>
        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <ul className="divide-y">{chosen.map((i) => <li key={i._id} className="flex items-center gap-3 py-3"><span className="min-w-0 flex-1 text-sm"><span className="font-medium">{i.name}</span><span className="block text-muted-foreground tabular-nums">{money(i.pricePaise * basket[i._id])}</span></span><Stepper item={i} qty={basket[i._id]} onChange={(qty) => set(i._id, qty)} /></li>)}</ul>
          <Input value={note} onChange={(e) => { setNote(e.target.value); setClientKey(""); }} maxLength={300} aria-label="Note for the kitchen" placeholder="Less spicy, no onion (optional)" className="mt-2 h-12" />
          <p className="mt-3 mb-4 text-sm text-muted-foreground">Tax is added. The order goes on your room bill.</p>
        </div>
        <div className="border-t px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <Button disabled={pending || !count} onClick={send} className="h-14 w-full justify-between rounded-xl px-5 text-base"><span>{pending ? "Sending" : "Place order"}</span><span className="tabular-nums">{money(total)}</span></Button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
