"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BedDouble, ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addRooms, createReservation, findGuests, getAvailability, getQuote, type BookingLine } from "@/actions/reservations";
import { RoomTag } from "@/components/hotel/room-tag";
import { EmptyState, FormField, Panel, Picker } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { addDays, money, shortDate, toPaise, weekdayDate } from "@/lib/format";
import { LABELS, SOURCES, type Availability, type BillingMode, type Day, type Id, type Quote, type RatePlan, type Source } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Line } from "./bits";
import { emptyPay, PayFields, payBody, payError, Stepper, StickyBar } from "./parts";
import { daysBetween, guard, newKey, nights, plural } from "./util";

type Row = { key: string; type: Id; ratePlan: Id; room: Id; rooms: number; adults: number; children: number; infants: number; price: string; withTax: boolean };
type May = { guests: boolean; deposit: boolean; price: boolean; checkIn: boolean };

const MAX_ROOMS = 20;
const MAX_NIGHTS = 90;
let serial = 0;

/** The server gets one line per room, so each quote line is one room. */
const toLines = (rows: Row[]): BookingLine[] =>
  rows.flatMap((r) => {
    const price = toPaise(r.price);
    const line: BookingLine = { type: r.type, ratePlan: r.ratePlan, adults: r.adults, children: r.children, infants: r.infants, ...(r.room && { room: r.room }), ...(price !== null && { manualPaise: price, manualIncludesTax: r.withTax }) };
    return Array.from({ length: r.room ? 1 : r.rooms }, () => line);
  });

export function BookingForm({ first, initial, plans, room, walkIn, rounds, add, may }: { first: Day; initial: Availability; plans: RatePlan[]; room?: Id; walkIn: boolean; rounds: boolean; add: { _id: Id; number: string } | null; may: May }) {
  const router = useRouter();
  const plan = plans.find((p) => p.isDefault) ?? plans[0];
  const newRow = (type: Id, roomId = ""): Row => ({ key: `row-${++serial}`, type, ratePlan: plan?._id ?? "", room: roomId, rooms: 1, adults: Math.min(2, initial.rows.find((r) => r.type._id === type)?.type.maxOccupancy ?? 2), children: 0, infants: 0, price: "", withTax: true });

  const [dates, setDates] = useState({ checkIn: initial.checkIn, checkOut: initial.checkOut });
  const [stock, setStock] = useState(initial);
  const [rows, setRows] = useState<Row[]>(() => {
    const type = room && initial.rows.find((r) => r.rooms.some((x) => x._id === room));
    return type ? [{ ...newRow(type.type._id, room), key: "row-first" }] : [];
  });
  const [quote, setQuote] = useState<{ for: string; data: Quote | null; error: string }>({ for: "", data: null, error: "" });
  const [guest, setGuest] = useState<Id>("");
  const [source, setSource] = useState<Source>(walkIn ? "walk_in" : "phone");
  const [billing, setBilling] = useState<BillingMode>("each");
  const [takeDeposit, setTakeDeposit] = useState(false);
  const [pay, setPay] = useState(emptyPay());
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const clientKey = useRef("");

  const stay = daysBetween(dates.checkIn, dates.checkOut);
  const lines = toLines(rows);
  const wanted = JSON.stringify([dates, lines]);
  const fresh = quote.for === wanted;
  // Each bill is rounded by itself, as the server does.
  const round = (paise: number) => (rounds ? Math.round(paise / 100) * 100 : paise);
  const total = billing === "master" && lines.length > 1 ? round(quote.data?.totalPaise ?? 0) : (quote.data?.lines ?? []).reduce((n, l) => n + round(l.totalPaise), 0);
  const missing = room && !initial.rows.some((r) => r.rooms.some((x) => x._id === room));
  const looking = stock.checkIn !== dates.checkIn || stock.checkOut !== dates.checkOut;

  const loadStock = async (checkIn: Day, checkOut: Day) => {
    const result = await guard(() => getAvailability(checkIn, checkOut));
    if (!result.success || !result.data) return setError(result.message ?? "Free rooms could not be checked. Try again.");
    const data = result.data;
    setStock(data);
    // A chosen room that is taken on the new dates goes back to "any room of this type".
    setRows((list) => list.map((r) => (r.room && !data.rows.some((t) => t.rooms.some((x) => x._id === r.room)) ? { ...r, room: "" } : r)));
  };

  useEffect(() => {
    if (stock.checkIn === dates.checkIn && stock.checkOut === dates.checkOut) return;
    const timer = setTimeout(() => void loadStock(dates.checkIn, dates.checkOut), 200);
    return () => clearTimeout(timer);
  }, [dates, stock]);

  useEffect(() => {
    const [when, list] = JSON.parse(wanted) as [typeof dates, BookingLine[]];
    if (!list.length) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await guard(() => getQuote(when.checkIn, when.checkOut, list));
      if (current) setQuote({ for: wanted, data: result.success ? (result.data ?? null) : null, error: result.success ? "" : (result.message ?? "") });
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  const setCheckIn = (value: Day) => value && setDates({ checkIn: value, checkOut: addDays(value, Math.max(1, Math.min(MAX_NIGHTS, stay))) });
  const setCheckOut = (value: Day) => value > dates.checkIn && setDates({ ...dates, checkOut: value });
  const change = (key: string, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const taken = new Set(rows.map((r) => r.room).filter(Boolean));
  const used = (type: Id) => rows.filter((r) => r.type === type).reduce((n, r) => n + r.rooms, 0);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setError("");
    if (!rows.length) return setError("Choose a room first.");
    if (!plan) return setError("Add a rate plan before taking bookings.");
    if (rows.some((r) => r.price.trim() && toPaise(r.price) === null)) return setError("Enter the price per night as an amount, such as 2500.");
    const deposit = takeDeposit && !add;
    if (deposit && payError(pay)) return setError(payError(pay));
    clientKey.current ||= newKey();
    const base = { clientKey: clientKey.current, ...dates, lines };

    start(async () => {
      const result = add
        ? await guard(() => addRooms(add._id, base))
        : await guard(() =>
            createReservation({
              ...base,
              guest: guest ? { _id: guest } : { name: text("name"), phone: text("phone"), ...(text("email") && { email: text("email") }), ...(text("nationality") && { nationality: text("nationality") }) },
              source,
              sourceRef: text("sourceRef"),
              groupName: text("groupName"),
              company: text("company"),
              billing: lines.length > 1 ? billing : "each",
              eta: text("eta"),
              notes: text("notes"),
              ...(deposit && { deposit: payBody(pay) }),
            }),
          );
      if (!result.success || !result.data) {
        setError(result.message ?? "The booking was not saved. Try again.");
        await loadStock(dates.checkIn, dates.checkOut);
        return;
      }
      const saved = result.data;
      toast.success(add ? `${plural(lines.length, "room")} added to ${saved.number}` : `${saved.number} booked`);
      const only = saved.stays.length === 1 ? saved.stays[0] : null;
      router.push(walkIn && only && may.checkIn ? `/stays/${only._id}/check-in` : `/reservations/${saved._id}`);
    });
  };

  const buttonText = saving ? "Saving" : add ? `Add ${plural(Math.max(1, lines.length), "room")}` : walkIn && may.checkIn && lines.length < 2 ? "Book and go to check-in" : lines.length > 1 ? `Book ${lines.length} rooms` : "Book";
  const totalText = <span className={cn("tabular-nums transition-opacity", !fresh && lines.length > 0 && "opacity-50")}>{lines.length && quote.data ? money(total) : "-"}</span>;
  const problem = error || (fresh && lines.length ? quote.error : "");
  const alert = problem && <p role="alert" className="text-sm text-destructive">{problem}</p>;

  return (
    <form onSubmit={submit}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid min-w-0 gap-4">
          <Panel title="Dates">
            <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <FormField label="Check-in" name="checkIn"><Input id="checkIn" type="date" required min={first} max={addDays(first, 540)} value={dates.checkIn} onChange={(e) => setCheckIn(e.target.value)} className="h-9" /></FormField>
              <FormField label="Check-out" name="checkOut"><Input id="checkOut" type="date" required min={addDays(dates.checkIn, 1)} max={addDays(dates.checkIn, MAX_NIGHTS)} value={dates.checkOut} onChange={(e) => setCheckOut(e.target.value)} className="h-9" /></FormField>
              <div className="col-span-2 sm:col-span-1"><Stepper label="Nights" value={stay} min={1} max={MAX_NIGHTS} onChange={(n) => setDates({ ...dates, checkOut: addDays(dates.checkIn, n) })} /></div>
            </div>
          </Panel>

          <Panel title="Rooms" flush action={<span aria-live="polite" className="text-sm text-muted-foreground">{looking ? "Checking" : `${stock.rows.reduce((n, r) => n + r.free, 0)} free for ${nights(stay)}`}</span>}>
            {missing && <p className="mx-4 mb-2 text-sm text-warning lg:mx-5">The room you picked is not free on these dates. Choose another.</p>}
            {!stock.rows.length && <EmptyState icon={BedDouble} title="No rooms to sell" text="Add room types and rooms first." />}
            <ul className={cn("divide-y border-t transition-opacity", looking && "opacity-60")}>
              {stock.rows.map((t) => {
                const mine = rows.filter((r) => r.type === t.type._id);
                const left = t.free - used(t.type._id);
                const ready = t.rooms.filter((r) => r.state === "vacant_ready");
                return (
                  <li key={t.type._id} className="px-4 py-3 lg:px-5">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{t.type.name}</p>
                        <p className="text-xs text-muted-foreground">
                          from {money(t.fromPaise)} a night, up to {plural(t.type.maxOccupancy, "guest")}
                          {t.minNights > stay && <span className="text-warning">, needs at least {nights(t.minNights)}</span>}
                          {t.free === 0 && t.freeAnyNight > 0 && <span className="text-warning">, free on each night but not in one room</span>}
                        </p>
                      </div>
                      <span className={cn("shrink-0 text-sm tabular-nums", t.free === 0 ? "font-semibold text-primary" : "text-muted-foreground")}>{t.free === 0 ? "Full" : `${t.free} free`}</span>
                      <Button type="button" variant="outline" disabled={left < 1 || lines.length >= MAX_ROOMS} onClick={() => setRows((list) => [...list, newRow(t.type._id, walkIn ? ready.find((r) => !taken.has(r._id))?._id : "")])}><Plus />Add</Button>
                    </div>

                    {walkIn && !mine.length && ready.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {ready.map((r) => <button key={r._id} type="button" onClick={() => setRows((list) => [...list, newRow(t.type._id, r._id)])} className="press cursor-pointer rounded-xl"><RoomTag number={r.number} state={r.state} size="sm" /></button>)}
                      </div>
                    )}

                    {mine.map((r) => (
                      <RowEditor key={r.key} row={r} type={t} plans={plans} mayPrice={may.price} taken={taken} left={left} spare={MAX_ROOMS - lines.length} onChange={(patch) => change(r.key, patch)} onRemove={() => setRows((list) => list.filter((x) => x.key !== r.key))} />
                    ))}
                  </li>
                );
              })}
            </ul>
          </Panel>

          {!add && (
            <>
              <Panel title="Guest">
                <div className="grid gap-4">
                  {may.guests && (
                    <FormField label="Returning guest" name="guest"><Picker name="guest" search={findGuests} placeholder="Search by name or phone" onPick={(o) => setGuest(o?.value ?? "")} /></FormField>
                  )}
                  {!guest && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label={may.guests ? "Or new guest, full name" : "Full name"} name="name"><Input id="name" name="name" required maxLength={120} autoComplete="off" className="h-9" /></FormField>
                      <FormField label="Phone" name="phone"><Input id="phone" name="phone" type="tel" required maxLength={16} autoComplete="off" className="h-9" /></FormField>
                      <FormField label="Email (optional)" name="email"><Input id="email" name="email" type="email" maxLength={160} autoComplete="off" className="h-9" /></FormField>
                      <FormField label="Nationality" name="nationality"><Input id="nationality" name="nationality" defaultValue="Indian" maxLength={60} autoComplete="off" className="h-9" /></FormField>
                    </div>
                  )}
                </div>
              </Panel>

              <Panel title="Booking">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Source" name="source">
                    <NativeSelect id="source" value={source} onChange={(e) => setSource(e.target.value as Source)} className="w-full [&>select]:h-9">{SOURCES.map((s) => <NativeSelectOption key={s} value={s}>{LABELS[s]}</NativeSelectOption>)}</NativeSelect>
                  </FormField>
                  {(source === "ota" || source === "agent" || source === "company") && <FormField label={source === "ota" ? "Booking number on the site" : "Their reference"} name="sourceRef"><Input id="sourceRef" name="sourceRef" maxLength={60} autoComplete="off" className="h-9" /></FormField>}
                  {(source === "agent" || source === "company") && <FormField label="Company or agent" name="company"><Input id="company" name="company" maxLength={160} className="h-9" /></FormField>}
                  {!walkIn && <FormField label="Arrival time (optional)" name="eta"><Input id="eta" name="eta" type="time" className="h-9" /></FormField>}
                  {lines.length > 1 && (
                    <>
                      <FormField label="Group name (optional)" name="groupName"><Input id="groupName" name="groupName" maxLength={120} placeholder="Mehta wedding" className="h-9" /></FormField>
                      <FormField label="Who pays" name="billing">
                        <NativeSelect id="billing" value={billing} onChange={(e) => setBilling(e.target.value as BillingMode)} className="w-full [&>select]:h-9"><NativeSelectOption value="each">{LABELS.each}</NativeSelectOption><NativeSelectOption value="master">{LABELS.master}</NativeSelectOption></NativeSelect>
                      </FormField>
                    </>
                  )}
                  <FormField label="Notes for staff (optional)" name="notes" className="sm:col-span-2"><Textarea id="notes" name="notes" rows={2} maxLength={1000} /></FormField>
                </div>
              </Panel>

              {may.deposit && (
                <Panel title="Deposit" action={<label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-9"><Checkbox checked={takeDeposit} onCheckedChange={(on) => setTakeDeposit(on === true)} />Take one now</label>}>
                  {takeDeposit ? (
                    <PayFields value={pay} onChange={setPay} quick={quote.data ? [...(stay > 1 ? [{ label: "First night", paise: round(quote.data.lines.reduce((n, l) => n + (l.nights[0]?.totalPaise ?? 0), 0)) }] : []), { label: "Full stay", paise: total }] : []} />
                  ) : <p className="text-sm text-muted-foreground">You can also take it later from the booking.</p>}
                </Panel>
              )}
            </>
          )}
        </div>

        <aside className="lg:sticky lg:top-20">
          <Panel title="Summary">
            <p className="text-sm">{weekdayDate(dates.checkIn)} to {weekdayDate(dates.checkOut)}, {nights(stay)}</p>
            {lines.length ? (
              <div className={cn("mt-3 border-t pt-2 transition-opacity", !fresh && "opacity-50")}>
                {quote.data?.lines.map((l, i) => (
                  <details key={i} className="group border-b py-1 last:border-b-0">
                    <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="flex min-w-0 items-center gap-1"><ChevronDown className="size-3.5 shrink-0 -rotate-90 transition-transform group-open:rotate-0" /><span className="truncate">{l.type.name}</span></span>
                      <span className="tabular-nums">{money(l.totalPaise)}</span>
                    </summary>
                    <div className="pb-1.5 pl-4.5">{l.nights.map((n) => <Line key={n.date} muted label={shortDate(n.date)} value={`${money(n.taxablePaise)} + ${money(n.cgstPaise + n.sgstPaise)} tax`} />)}</div>
                  </details>
                ))}
                {quote.data && (
                  <div className="mt-1 border-t pt-2">
                    <Line label="Before tax" value={money(quote.data.taxablePaise)} muted />
                    <Line label="Tax" value={money(quote.data.taxPaise)} muted />
                    {total !== quote.data.totalPaise && <Line label="Round off" value={money(total - quote.data.totalPaise)} muted />}
                    <Line label="Total" value={money(total)} strong />
                    {takeDeposit && Boolean(toPaise(pay.amount)) && <Line label="Left after deposit" value={money(total - (toPaise(pay.amount) ?? 0))} />}
                  </div>
                )}
              </div>
            ) : <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">Add a room to see the price with tax.</p>}
            <div className="mt-3 hidden gap-2 lg:grid">{alert}<Button type="submit" size="lg" disabled={saving || !lines.length} className="h-11 w-full text-base">{buttonText}</Button></div>
          </Panel>
        </aside>
      </div>

      <StickyBar className="lg:hidden">
        {alert && <div className="px-1 pb-2">{alert}</div>}
        <div className="flex items-center gap-3">
          <div className="pl-1.5 leading-tight"><p className="text-xs text-muted-foreground">Total with tax</p><p className="text-lg font-semibold">{totalText}</p></div>
          <Button type="submit" size="lg" disabled={saving || !lines.length} className="h-12 min-w-0 flex-1 text-base">{buttonText}</Button>
        </div>
      </StickyBar>
    </form>
  );
}

function RowEditor({ row, type, plans, mayPrice, taken, left, spare, onChange, onRemove }: { row: Row; type: Availability["rows"][number]; plans: RatePlan[]; mayPrice: boolean; taken: Set<Id>; left: number; spare: number; onChange: (patch: Partial<Row>) => void; onRemove: () => void }) {
  const picked = type.rooms.find((r) => r._id === row.room);
  const guests = row.adults + row.children;
  const max = type.type.maxOccupancy;
  return (
    <div className="spring-in mt-3 rounded-xl bg-muted p-3">
      <div className="flex flex-wrap items-end gap-3">
        {picked && <RoomTag number={picked.number} state={picked.state} size="sm" />}
        <FormField label="Room" name={`${row.key}-room`} className="min-w-0 flex-1">
          <NativeSelect id={`${row.key}-room`} value={row.room} onChange={(e) => onChange({ room: e.target.value, rooms: 1 })} className="w-full [&>select]:h-9 [&>select]:bg-card">
            <NativeSelectOption value="">Any free {type.type.name}</NativeSelectOption>
            {type.rooms.filter((r) => r._id === row.room || !taken.has(r._id)).map((r) => <NativeSelectOption key={r._id} value={r._id}>{r.number}, {LABELS[r.state].toLowerCase()}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormField label="Plan" name={`${row.key}-plan`} className="order-last min-w-0 flex-1 basis-full sm:order-none sm:basis-0">
          <NativeSelect id={`${row.key}-plan`} value={row.ratePlan} onChange={(e) => onChange({ ratePlan: e.target.value })} className="w-full [&>select]:h-9 [&>select]:bg-card">
            {plans.map((p) => <NativeSelectOption key={p._id} value={p._id}>{p.name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <Button type="button" variant="ghost" size="icon-lg" aria-label={`Remove ${type.type.name}`} onClick={onRemove}><Trash2 /></Button>
      </div>
      <div className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:flex lg:flex-wrap">
        <Stepper label="Adults" value={row.adults} min={1} max={Math.max(1, max - row.children)} onChange={(adults) => onChange({ adults })} />
        <Stepper label="Children" value={row.children} max={Math.max(0, max - row.adults)} onChange={(children) => onChange({ children })} />
        <Stepper label="Infants" value={row.infants} max={4} onChange={(infants) => onChange({ infants })} />
        {!row.room && <Stepper label="Rooms" hint="like this" value={row.rooms} min={1} max={row.rooms + Math.max(0, Math.min(left, spare))} onChange={(rooms) => onChange({ rooms })} />}
        {mayPrice && (
          <FormField label="Price a night" name={`${row.key}-price`} className="sm:col-span-2">
            <div className="flex items-center gap-3">
              <Input id={`${row.key}-price`} inputMode="decimal" autoComplete="off" placeholder="Standard" value={row.price} onChange={(e) => onChange({ price: e.target.value })} className="h-9 w-32 bg-card tabular-nums" />
              {row.price.trim() && <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-9"><Checkbox checked={row.withTax} onCheckedChange={(on) => onChange({ withTax: on === true })} />Tax included</label>}
            </div>
          </FormField>
        )}
      </div>
      {guests >= max && <p className="mt-2 text-xs text-muted-foreground">{type.type.name} takes up to {plural(max, "guest")}.</p>}
    </div>
  );
}
