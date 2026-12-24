"use client";

import { useState } from "react";
import { deleteRateRule, saveRatePlan, saveRateRule } from "@/actions/rates";
import { ConfirmButton, FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Result } from "@/lib/base-types";
import { toPaise } from "@/lib/format";
import { CANCEL_FEES, LABELS, MEAL_PLANS, type CancelFee, type MealPlan, type RatePlan, type RateRule, type Ref, type RuleKind } from "@/lib/types";
import { AmountInput, ChoiceTiles } from "./controls";
import { field, guard, rupees, toBps, WEEKDAYS } from "./helpers";

const bad = (message: string): Result => ({ success: false, message });
const CHIP = "press flex h-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:h-9";

function Chips({ name, options, chosen }: { name: string; options: { value: string; label: string }[]; chosen: string[] }) {
  return <div className="flex flex-wrap gap-1.5">{options.map((o) => <label key={o.value} className={CHIP}><input type="checkbox" name={name} value={o.value} defaultChecked={chosen.includes(o.value)} className="sr-only" />{o.label}</label>)}</div>;
}

export function RuleForm({ rule, types, today, trigger }: { rule?: RateRule; types: Ref[]; today: string; trigger: React.ReactElement }) {
  const [kind, setKind] = useState<string>(rule?.kind ?? "percent");
  const [way, setWay] = useState(rule && rule.value < 0 ? "down" : "up");

  const save = async (form: FormData): Promise<Result> => {
    const size = kind === "percent" ? toBps(form.get("value")) : toPaise(form.get("value"));
    if (size === null || (kind === "fixed" && !size)) return bad("Enter the change as a number.");
    const [from, to] = [field(form, "from"), field(form, "to")];
    if (to < from) return bad("The last night must be on or after the first night.");
    const result = await guard(() =>
      saveRateRule(rule?._id ?? null, {
        name: field(form, "name"),
        roomTypes: form.getAll("roomTypes").map(String),
        from,
        to,
        weekdays: form.getAll("weekdays").map(Number),
        kind: kind as RuleKind,
        value: kind !== "fixed" && way === "down" ? -size : size,
        minNights: Number(form.get("minNights")) || 1,
        priority: Number(form.get("priority")) || 0,
        active: field(form, "active") !== "no",
      }),
    );
    return result.success ? { success: true, message: "Season saved" } : result;
  };

  return (
    <FormDialog trigger={trigger} title={rule ? rule.name : "Add a season or rule"} description="Changes the nightly price for these dates. Bookings already made keep their price." action={save}>
      <FormField label="Name" name="name"><Input id="name" name="name" required maxLength={60} defaultValue={rule?.name} placeholder="Diwali week" className="h-9" /></FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="First night" name="from"><Input id="from" name="from" type="date" required defaultValue={rule?.from ?? today} className="h-9" /></FormField>
        <FormField label="Last night" name="to"><Input id="to" name="to" type="date" required defaultValue={rule?.to ?? today} className="h-9" /></FormField>
      </div>
      <div className="grid gap-1.5"><p className="text-sm font-medium">Room types <span className="font-normal text-muted-foreground">(none chosen means all)</span></p><Chips name="roomTypes" options={types.map((t) => ({ value: t._id, label: t.name }))} chosen={rule?.roomTypes.map((t) => t._id) ?? []} /></div>
      <div className="grid gap-1.5"><p className="text-sm font-medium">Days <span className="font-normal text-muted-foreground">(none chosen means every day)</span></p><Chips name="weekdays" options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} chosen={rule?.weekdays.map(String) ?? []} /></div>
      <ChoiceTiles name="kind" value={kind} onChange={setKind} options={[{ value: "percent", label: "Percent" }, { value: "amount", label: "Rupees" }, { value: "fixed", label: "Fixed price" }]} />
      <div className="grid grid-cols-2 items-end gap-3">
        {kind !== "fixed" && <ChoiceTiles name="way" value={way} onChange={setWay} className="grid-cols-2" options={[{ value: "up", label: "Add" }, { value: "down", label: "Take off" }]} />}
        <FormField label={kind === "percent" ? "Percent" : kind === "fixed" ? "Price for a night" : "Amount"} name="value">
          {kind === "percent" ? <Input key="percent" id="value" name="value" inputMode="decimal" required defaultValue={rule?.kind === "percent" ? Math.abs(rule.value) / 100 : ""} className="h-9" /> : <AmountInput key={kind} id="value" required defaultValue={rule?.kind === kind ? rupees(Math.abs(rule.value)) : ""} />}
        </FormField>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Minimum nights" name="minNights"><Input id="minNights" name="minNights" type="number" min={1} max={30} defaultValue={rule?.minNights ?? 1} className="h-9" /></FormField>
        <FormField label="Priority" name="priority" hint="Higher wins"><Input id="priority" name="priority" type="number" min={0} max={99} defaultValue={rule?.priority ?? 10} className="h-9" /></FormField>
        <FormField label="In use" name="active"><NativeSelect id="active" name="active" defaultValue={rule && !rule.active ? "no" : "yes"} className="w-full [&>select]:h-9"><NativeSelectOption value="yes">Yes</NativeSelectOption><NativeSelectOption value="no">No</NativeSelectOption></NativeSelect></FormField>
      </div>
    </FormDialog>
  );
}

export function DeleteRule({ rule }: { rule: RateRule }) {
  return <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Remove" title={`Remove ${rule.name}?`} text="New bookings go back to the normal price for these dates." action={() => guard(() => deleteRateRule(rule._id))} successMessage="Season removed" />;
}

function FeeFields({ name, label, fee, bps }: { name: string; label: string; fee: CancelFee; bps: number }) {
  const [value, setValue] = useState<string>(fee);
  return (
    <div className="grid grid-cols-[1fr_6rem] gap-2">
      <FormField label={label} name={name}><NativeSelect id={name} name={name} value={value} onChange={(e) => setValue(e.target.value)} className="w-full [&>select]:h-9">{CANCEL_FEES.map((f) => <NativeSelectOption key={f} value={f}>{f === "none" ? "No fee" : f === "percent" ? "Percent of the stay" : LABELS[f]}</NativeSelectOption>)}</NativeSelect></FormField>
      {value === "percent" && <FormField label="Percent" name={`${name}Bps`}><Input id={`${name}Bps`} name={`${name}Bps`} inputMode="decimal" required defaultValue={bps ? bps / 100 : ""} className="h-9" /></FormField>}
    </div>
  );
}

export function PlanForm({ plan, trigger }: { plan?: RatePlan; trigger: React.ReactElement }) {
  const [meal, setMeal] = useState<string>(plan?.mealPlan ?? "EP");
  const save = async (form: FormData): Promise<Result> => {
    const adult = meal === "EP" ? 0 : toPaise(form.get("mealAdult"));
    const child = meal === "EP" ? 0 : toPaise(form.get("mealChild"));
    if (adult === null || child === null) return bad("Enter the meal prices.");
    const cancelFeeBps = field(form, "cancelFee") === "percent" ? toBps(form.get("cancelFeeBps")) : 0;
    const noShowFeeBps = field(form, "noShowFee") === "percent" ? toBps(form.get("noShowFeeBps")) : 0;
    if (cancelFeeBps === null || noShowFeeBps === null || cancelFeeBps > 10_000 || noShowFeeBps > 10_000) return bad("Enter a fee from 0 to 100 percent.");
    const result = await guard(() =>
      saveRatePlan(plan?._id ?? null, {
        code: field(form, "code").toUpperCase(),
        name: field(form, "name"),
        mealPlan: meal as MealPlan,
        mealAdultPaise: adult,
        mealChildPaise: child,
        freeCancelHours: Number(form.get("freeCancelHours")) || 0,
        cancelFee: field(form, "cancelFee") as CancelFee,
        cancelFeeBps,
        noShowFee: field(form, "noShowFee") as CancelFee,
        noShowFeeBps,
        isDefault: field(form, "isDefault") === "yes",
        active: field(form, "active") !== "no",
      }),
    );
    return result.success ? { success: true, message: "Plan saved" } : result;
  };
  return (
    <FormDialog trigger={trigger} title={plan ? plan.name : "Add a rate plan"} description="Meals and the cancellation rule that go with a price." action={save}>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <FormField label="Name" name="name"><Input id="name" name="name" required maxLength={60} defaultValue={plan?.name} placeholder="With breakfast" className="h-9" /></FormField>
        <FormField label="Code" name="code"><Input id="code" name="code" required maxLength={10} defaultValue={plan?.code} placeholder="CP" className="h-9 uppercase" /></FormField>
      </div>
      <ChoiceTiles name="mealPlan" value={meal} onChange={setMeal} className="grid-cols-2" options={MEAL_PLANS.map((m) => ({ value: m, label: LABELS[m] }))} />
      {meal !== "EP" && (
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Meals, per adult a night" name="mealAdult"><AmountInput id="mealAdult" required defaultValue={plan ? rupees(plan.mealAdultPaise) : ""} /></FormField>
          <FormField label="Meals, per child a night" name="mealChild"><AmountInput id="mealChild" required defaultValue={plan ? rupees(plan.mealChildPaise) : ""} /></FormField>
        </div>
      )}
      <FormField label="Free cancellation until, hours before arrival" name="freeCancelHours" hint="0 means free until check-in time."><Input id="freeCancelHours" name="freeCancelHours" type="number" min={0} max={8760} defaultValue={plan?.freeCancelHours ?? 48} className="h-9" /></FormField>
      <FeeFields name="cancelFee" label="Fee for a later cancellation" fee={plan?.cancelFee ?? "first_night"} bps={plan?.cancelFeeBps ?? 0} />
      <FeeFields name="noShowFee" label="Fee when the guest does not come" fee={plan?.noShowFee ?? "first_night"} bps={plan?.noShowFeeBps ?? 0} />
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Chosen first for new bookings" name="isDefault"><NativeSelect id="isDefault" name="isDefault" defaultValue={plan?.isDefault ? "yes" : "no"} className="w-full [&>select]:h-9"><NativeSelectOption value="yes">Yes</NativeSelectOption><NativeSelectOption value="no">No</NativeSelectOption></NativeSelect></FormField>
        <FormField label="In use" name="active"><NativeSelect id="active" name="active" defaultValue={plan && !plan.active ? "no" : "yes"} className="w-full [&>select]:h-9"><NativeSelectOption value="yes">Yes</NativeSelectOption><NativeSelectOption value="no">No</NativeSelectOption></NativeSelect></FormField>
      </div>
    </FormDialog>
  );
}
