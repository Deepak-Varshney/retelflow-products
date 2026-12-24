"use client";

import { useMemo, useState, useTransition } from "react";
import { Minus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { placeOrder } from "@/actions/orders";
import { EmptyState, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import { LABELS, ORDER_TYPES, type MenuItem, type OrderRoom, type OrderType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChoiceTiles, useRepeatKey } from "./controls";
import { guard } from "./helpers";
import { DietMark } from "./kitchen-board";

type Line = { qty: number; note: string };

export function NewOrder({ rooms, menu, trigger }: { rooms: OrderRoom[]; menu: MenuItem[]; trigger: React.ReactElement }) {
  const key = useRepeatKey();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [stay, setStay] = useState("");
  const [type, setType] = useState<string>("room_service");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [basket, setBasket] = useState<Record<string, Line>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const items = useMemo(() => menu.filter((m) => m.available), [menu]);
  const categories = [...new Set(items.map((m) => m.category))];
  const term = query.trim().toLowerCase();
  const shown = items.filter((m) => (term ? m.name.toLowerCase().includes(term) : !category || m.category === category));
  const room = rooms.find((r) => r.stay === stay);
  const chosen = menu.filter((m) => basket[m._id]);
  const count = chosen.reduce((sum, m) => sum + basket[m._id].qty, 0);
  const total = chosen.reduce((sum, m) => sum + basket[m._id].qty * m.pricePaise, 0);

  const change = (id: string, by: number) =>
    setBasket((now) => {
      const qty = Math.min(50, (now[id]?.qty ?? 0) + by);
      const next = { ...now };
      if (qty <= 0) delete next[id];
      else next[id] = { qty, note: now[id]?.note ?? "" };
      return next;
    });

  const send = () =>
    start(async () => {
      setError("");
      const lines = chosen.map((m) => ({ menuItem: m._id, qty: basket[m._id].qty, note: basket[m._id].note.trim() || undefined }));
      const result = await guard(() => placeOrder({ clientKey: key.take(), stay, type: type as OrderType, items: lines, note: note.trim() || undefined }));
      if (!result.success) return setError(result.message ?? "The order was not sent. Try again.");
      key.renew();
      toast.success(`Order ${result.data?.number ?? ""} for room ${room?.roomNumber} sent to the kitchen`);
      setOpen(false);
      setStay("");
      setBasket({});
      setNote("");
      setQuery("");
    });

  return (
    <ResponsiveDialog trigger={trigger} title={room ? `Order for room ${room.roomNumber}` : "New order"} description={room ? `${room.guestName}. ${LABELS[room.mealPlan]}.` : "Choose the room. The bill gets the charge when the order is delivered."} open={open} onOpenChange={setOpen} wide>
      {!room ? (
        <div className="overflow-y-auto px-5 pb-6">
          {!rooms.length ? <EmptyState title="No guests in the house" text="An order can be placed after a guest checks in." /> : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {rooms.map((r) => (
                <li key={r.stay}><button type="button" onClick={() => setStay(r.stay)} className="press w-full cursor-pointer rounded-xl border bg-card p-3 text-left hover:border-primary hover:bg-brand-soft"><span className="block font-display text-2xl leading-none font-semibold">{r.roomNumber}</span><span className="mt-1.5 block truncate text-sm text-muted-foreground">{r.guestName}</span></button></li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-3 px-5 pb-3">
            <div className="flex items-center gap-2">
              <ChoiceTiles name="type" value={type} onChange={setType} className="flex-1 grid-cols-2" options={ORDER_TYPES.map((t) => ({ value: t, label: LABELS[t] }))} />
              <Button variant="ghost" onClick={() => setStay("")}>Change room</Button>
            </div>
            <div className="relative"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" aria-label="Search the menu" placeholder="Search the menu" value={query} onChange={(e) => setQuery(e.target.value)} className="h-10 pl-9" /></div>
            {!term && (
              <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5">
                {["", ...categories].map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={cn("press h-11 shrink-0 cursor-pointer rounded-lg border px-3 text-sm lg:h-8", category === c && "border-primary bg-brand-soft font-medium text-brand")}>{c || "All"}</button>)}
              </div>
            )}
          </div>
          <ul className="min-h-40 flex-1 divide-y overflow-y-auto border-t px-5">
            {shown.map((m) => {
              const line = basket[m._id];
              return (
                <li key={m._id} className="py-2">
                  <div className="flex items-center gap-3">
                    <DietMark diet={m.diet} />
                    <button type="button" onClick={() => change(m._id, 1)} className="min-h-11 min-w-0 flex-1 cursor-pointer text-left text-sm"><span className="block font-medium">{m.name}</span><span className="text-muted-foreground tabular-nums">{money(m.pricePaise)}</span></button>
                    {line && <><Button variant="outline" size="icon" aria-label={`One less ${m.name}`} onClick={() => change(m._id, -1)}><Minus /></Button><span className="w-6 text-center font-semibold tabular-nums">{line.qty}</span></>}
                    <Button variant="outline" size="icon" aria-label={`Add ${m.name}`} onClick={() => change(m._id, 1)}><Plus /></Button>
                  </div>
                  {line && <Input aria-label={`Note for ${m.name}`} placeholder="Note for the cook, such as less spicy" maxLength={120} value={line.note} onChange={(e) => setBasket((now) => ({ ...now, [m._id]: { ...line, note: e.target.value } }))} className="mt-1.5 h-9" />}
                </li>
              );
            })}
            {!shown.length && <li className="py-8 text-center text-sm text-muted-foreground">{items.length ? "Nothing on the menu matches." : "The menu has no available items."}</li>}
          </ul>
          <div className="grid gap-2.5 border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Input aria-label="Note for the whole order" placeholder="Note for the whole order" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className="h-9" />
            <Button size="lg" className="h-12 w-full text-base" disabled={!count || pending} onClick={send}>{pending ? "Sending" : count ? `Send ${count} ${count === 1 ? "item" : "items"}, ${money(total)} before tax` : "Choose items"}</Button>
          </div>
        </>
      )}
    </ResponsiveDialog>
  );
}
