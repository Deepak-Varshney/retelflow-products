import type { Metadata } from "next";
import { CalendarRange, Plus, Tag } from "lucide-react";
import { api, apiData } from "@/api/base";
import { isDay, percent, WEEKDAYS } from "@/components/desk/two/helpers";
import { DeleteRule, PlanForm, RuleForm } from "@/components/desk/two/rate-forms";
import { RateGrid } from "@/components/desk/two/rate-grid";
import { DataList, EmptyState, PageHeader, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type CancelFee, type HotelSettings, type RateCalendar, type RatePlan, type RateRule, type RoomType } from "@/lib/types";

export const metadata: Metadata = { title: "Rates" };

const change = (r: RateRule) => (r.kind === "fixed" ? `${money(r.value)} a night` : `${r.value < 0 ? "-" : "+"}${r.kind === "percent" ? percent(Math.abs(r.value)) : money(Math.abs(r.value))}`);
const fee = (kind: CancelFee, bps: number) => (kind === "none" ? "No fee" : kind === "percent" ? `${percent(bps)} of the stay` : LABELS[kind]);
const meals = (p: RatePlan) => (p.mealPlan === "EP" ? "No meals" : `${money(p.mealAdultPaise)} per adult, ${money(p.mealChildPaise)} per child`);

export default async function RatesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("rates");
  const params = await searchParams;
  const tab = params.tab === "rules" || params.tab === "plans" ? params.tab : "grid";
  const today = todayIST();
  const create = can(me, "rates", "create");
  const edit = can(me, "rates", "update");

  return (
    <>
      <PageHeader title="Rates" description={edit ? "Prices for new bookings." : "Prices for new bookings. Your role can look but not change them."}>
        {tab === "plans" && create && <PlanForm trigger={<Button><Plus />Add plan</Button>} />}
        {tab === "rules" && create && <RuleForm types={await types(can(me, "rooms"))} today={today} trigger={<Button><Plus />Add season</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented name="tab" options={[{ value: "grid", label: "Price grid" }, { value: "rules", label: "Seasons and rules" }, { value: "plans", label: "Plans" }]} />
        {tab === "grid" && <Segmented name="days" options={[{ value: "14", label: "14 days" }, { value: "30", label: "30 days" }]} />}
      </div>
      {tab === "grid" && <Grid from={isDay(params.from) ? params.from : today} days={params.days === "30" ? 30 : 14} edit={edit} today={today} weekendDays={(me.org.settings as Partial<HotelSettings>).weekendDays ?? []} />}
      {tab === "rules" && <Rules today={today} edit={edit} remove={can(me, "rates", "delete")} readTypes={can(me, "rooms")} />}
      {tab === "plans" && <Plans edit={edit} />}
    </>
  );
}

const types = async (allowed: boolean) => (allowed ? (await apiData<RoomType[]>("/room-types", [])).filter((t) => t.active).map((t) => ({ _id: t._id, name: t.name })) : []);

async function Grid({ from, days, edit, today, weekendDays }: { from: string; days: number; edit: boolean; today: string; weekendDays: number[] }) {
  const result = await api<RateCalendar>("/rates/calendar", { query: { from, days } });
  if (!result.success) throw new Error(result.message);
  if (!result.data.rows.length) return <div className="rounded-xl border bg-card"><EmptyState icon={CalendarRange} title="No room types yet" text="Add room types first. Their normal prices show here." /></div>;
  return <RateGrid key={`${from}-${days}`} calendar={result.data} editable={edit} today={today} weekendDays={weekendDays} />;
}

async function Rules({ today, edit, remove, readTypes }: { today: string; edit: boolean; remove: boolean; readTypes: boolean }) {
  const [all, roomTypes] = await Promise.all([apiData<RateRule[]>("/rate-rules", []), types(readTypes)]);
  const byHand = (r: RateRule) => r.kind === "fixed" && r.priority === 100 && r.from === r.to;
  const rules = all.filter((r) => !byHand(r)).sort((a, b) => Number(b.to >= today) - Number(a.to >= today) || a.from.localeCompare(b.from));
  const single = all.filter((r) => byHand(r) && r.to >= today).length;
  const when = (r: RateRule) => <><span className="block">{date(r.from)} to {date(r.to)}</span><span className="text-xs text-muted-foreground">{r.weekdays.length ? r.weekdays.map((d) => WEEKDAYS[d]).join(", ") : "Every day"}</span></>;
  const state = (r: RateRule) => (!r.active ? <StatusBadge status="off">Off</StatusBadge> : r.to < today ? <StatusBadge status="past">Past</StatusBadge> : r.from <= today ? <StatusBadge status="now" tone="success">Running</StatusBadge> : <StatusBadge status="next" tone="info">Coming</StatusBadge>);
  const actions = (r: RateRule) => <div className="flex justify-end gap-1">{remove && <DeleteRule rule={r} />}{edit && <RuleForm rule={r} types={roomTypes} today={today} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}</div>;
  return (
    <>
      <DataList
        rows={rules}
        empty={<EmptyState icon={CalendarRange} title="No seasons yet" text="Add one for a festival, a wedding season or quiet weekdays." />}
        columns={[
          { key: "name", label: "Name", render: (r) => <span className="font-medium">{r.name}</span> },
          { key: "when", label: "Nights", render: when },
          { key: "types", label: "Rooms", render: (r) => r.roomTypes.map((t) => t.name).join(", ") || "All types", className: "whitespace-normal" },
          { key: "change", label: "Price", align: "right", render: (r) => <span className="font-semibold">{change(r)}</span> },
          { key: "min", label: "Min. nights", align: "right", render: (r) => r.minNights },
          { key: "priority", label: "Priority", align: "right", render: (r) => r.priority },
          { key: "state", label: "", render: state },
          { key: "actions", label: "", align: "right", render: actions },
        ]}
        card={(r) => (
          <div className="text-sm">
            <div className="flex items-start justify-between gap-3"><p className="text-base font-medium">{r.name}</p><span className="font-semibold tabular-nums">{change(r)}</span></div>
            <div className="mt-1 flex items-end justify-between gap-3"><div className="min-w-0">{when(r)}<p className="text-xs text-muted-foreground">{r.roomTypes.map((t) => t.name).join(", ") || "All types"}{r.minNights > 1 && `, at least ${r.minNights} nights`}</p></div>{state(r)}</div>
            {actions(r)}
          </div>
        )}
      />
      {single > 0 && <p className="mt-3 text-sm text-muted-foreground">{single} {single === 1 ? "price" : "prices"} set by hand on the grid. They win over seasons. Clear them on the grid with Normal price.</p>}
    </>
  );
}

async function Plans({ edit }: { edit: boolean }) {
  const plans = await apiData<RatePlan[]>("/rate-plans", []);
  if (!plans.length) return <div className="rounded-xl border bg-card"><EmptyState icon={Tag} title="No rate plans yet" text="A booking needs a plan. Start with a room only plan." /></div>;
  return (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {plans.map((p) => (
        <li key={p._id} className="flex flex-col rounded-xl border bg-card p-4 lg:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><p className="font-display text-lg leading-tight font-semibold">{p.name}</p><p className="text-sm text-muted-foreground">{p.code}, {LABELS[p.mealPlan].toLowerCase()}</p></div>
            {p.isDefault ? <StatusBadge status="default" tone="brand">Used first</StatusBadge> : !p.active && <StatusBadge status="off">Off</StatusBadge>}
          </div>
          <dl className="mt-4 grid flex-1 content-start gap-2 text-sm">
            <Line name="Meals">{meals(p)}</Line>
            <Line name="Free cancellation">{p.cancelFee === "none" ? "Always" : p.freeCancelHours ? `Until ${p.freeCancelHours} hours before` : "Until check-in time"}</Line>
            <Line name="After that">{fee(p.cancelFee, p.cancelFeeBps)}</Line>
            <Line name="No-show">{fee(p.noShowFee, p.noShowFeeBps)}</Line>
          </dl>
          {edit && <div className="mt-3 flex justify-end"><PlanForm plan={p} trigger={<Button variant="outline" size="sm">Edit</Button>} /></div>}
        </li>
      ))}
    </ul>
  );
}

function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className="text-right">{children}</dd></div>;
}
