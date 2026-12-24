"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Plus, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { removeMenuItem, saveMenuItem } from "@/actions/menu";
import { ConfirmButton, EmptyState, FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Result } from "@/lib/base-types";
import { money, toPaise } from "@/lib/format";
import { DIETS, LABELS, type MenuItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AmountInput, ChoiceTiles } from "./controls";
import { field, guard, rupees } from "./helpers";
import { DietMark } from "./kitchen-board";

export function MenuItemForm({ item, categories, trigger, nextSort = 0 }: { item?: MenuItem; categories: string[]; trigger: React.ReactElement; nextSort?: number }) {
  const [diet, setDiet] = useState<string>(item?.diet ?? "veg");
  const save = async (form: FormData): Promise<Result> => {
    const pricePaise = toPaise(form.get("price"));
    if (pricePaise === null) return { success: false, message: "Enter a price." };
    const result = await guard(() => saveMenuItem(item?._id ?? null, { name: field(form, "name"), category: field(form, "category"), description: field(form, "description"), pricePaise, diet: diet as MenuItem["diet"], ...(item ? {} : { available: true, sort: nextSort }) }));
    return result.success ? { success: true, message: item ? "Item saved" : "Item added" } : result;
  };
  return (
    <FormDialog trigger={trigger} title={item ? item.name : "Add an item"} action={save} submitLabel={item ? "Save" : "Add item"}>
      <FormField label="Name" name="name"><Input id="name" name="name" required maxLength={80} defaultValue={item?.name} className="h-9" /></FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Category" name="category"><Input id="category" name="category" list="menu-categories" required maxLength={40} defaultValue={item?.category} autoComplete="off" className="h-9" /><datalist id="menu-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></FormField>
        <FormField label="Price before tax" name="price"><AmountInput id="price" required defaultValue={item ? rupees(item.pricePaise) : ""} /></FormField>
      </div>
      <ChoiceTiles name="diet" value={diet} onChange={setDiet} options={DIETS.map((d) => ({ value: d, label: LABELS[d] }))} />
      <FormField label="Description" name="description"><Input id="description" name="description" maxLength={160} defaultValue={item?.description} className="h-9" /></FormField>
    </FormDialog>
  );
}

export function MenuList({ items, canEdit, canRemove }: { items: MenuItem[]; canEdit: boolean; canRemove: boolean }) {
  const [, start] = useTransition();
  const [list, flip] = useOptimistic(items, (now, change: { id: string; available: boolean }) => now.map((m) => (m._id === change.id ? { ...m, available: change.available } : m)));
  const categories = [...new Set(list.map((m) => m.category))];

  const toggle = (item: MenuItem, available: boolean) =>
    start(async () => {
      flip({ id: item._id, available });
      const result = await guard(() => saveMenuItem(item._id, { available }));
      if (!result.success) toast.error(result.message ?? "Not saved. Try again.");
    });

  if (!list.length) return <div className="rounded-xl border bg-card"><EmptyState icon={UtensilsCrossed} title="Nothing on the menu here" text="Add the dishes guests can order to their room." /></div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {categories.map((category) => {
        const rows = list.filter((m) => m.category === category).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
        return (
          <section key={category} className="overflow-hidden rounded-xl border bg-card">
            <h2 className="flex items-baseline justify-between px-4 pt-4 pb-2 text-lg font-semibold lg:px-5">{category}<span className="font-sans text-xs font-normal tracking-normal text-muted-foreground">{rows.filter((m) => m.available).length} of {rows.length} available</span></h2>
            <ul className="divide-y">
              {rows.map((m) => (
                <li key={m._id} className="flex min-h-14 items-center gap-3 px-4 py-2 lg:px-5">
                  <DietMark diet={m.diet} />
                  <div className={cn("min-w-0 flex-1 text-sm", !m.available && "text-muted-foreground")}>
                    <p className="font-medium">{m.name}</p>
                    <p className="text-xs text-muted-foreground"><span className="tabular-nums">{money(m.pricePaise)}</span>{m.description && `, ${m.description}`}{!m.available && ", not available"}</p>
                  </div>
                  {canRemove && <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Remove" title={`Remove ${m.name}?`} text="It leaves the menu. Past orders keep it. If it is only finished for today, switch it off instead." action={() => guard(() => removeMenuItem(m._id))} successMessage="Item removed" />}
                  {canEdit && <MenuItemForm item={m} categories={categories} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                  <Switch checked={m.available} disabled={!canEdit} onCheckedChange={(on) => toggle(m, on)} aria-label={`${m.name} available`} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function AddMenuItem({ categories, nextSort }: { categories: string[]; nextSort: number }) {
  return <MenuItemForm categories={categories} nextSort={nextSort} trigger={<Button><Plus />Add item</Button>} />;
}
