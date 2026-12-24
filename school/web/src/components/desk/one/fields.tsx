import Link from "next/link";
import { MessageCircle, Phone } from "lucide-react";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Choice = { value: string; label: string };

export const say = (value: string) => LABELS[value] ?? label(value);
export const choices = (list: readonly string[]): Choice[] => list.map((value) => ({ value, label: say(value) }));
export const fromRefs = (list: { _id: string; name?: string; label?: string }[]): Choice[] => list.map((r) => ({ value: r._id, label: r.label ?? r.name ?? "" }));

type FieldProps = { label: string; name: string; hint?: string; fieldClass?: string };

export function TextField({ label: title, name, hint, fieldClass, className, ...props }: FieldProps & Omit<React.ComponentProps<"input">, "name">) {
  return (
    <FormField label={title} name={name} hint={hint} className={fieldClass}>
      <Input id={name} name={name} className={cn("h-9", className)} {...props} />
    </FormField>
  );
}

export function SelectField({ label: title, name, hint, fieldClass, options, placeholder, ...props }: FieldProps & { options: Choice[]; placeholder?: string } & Omit<React.ComponentProps<"select">, "name" | "size" | "className">) {
  return (
    <FormField label={title} name={name} hint={hint} className={fieldClass}>
      <NativeSelect id={name} name={name} className="w-full [&>select]:h-9" {...props}>
        {placeholder !== undefined && <NativeSelectOption value="">{placeholder}</NativeSelectOption>}
        {options.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
      </NativeSelect>
    </FormField>
  );
}

/** Submits "on" under `name` when ticked. */
export function CheckField({ label: title, name, hint, defaultChecked, value, className }: { label: string; name: string; hint?: string; defaultChecked?: boolean; value?: string; className?: string }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 py-2 lg:min-h-9", className)}>
      <Checkbox name={name} value={value} defaultChecked={defaultChecked} className="mt-0.5" />
      <span className="text-sm">
        {title}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

export function LinkButton({ href, children, ...props }: { href: string } & Omit<React.ComponentProps<typeof Button>, "render" | "nativeButton">) {
  return <Button nativeButton={false} render={<Link href={href} />} {...props}>{children}</Button>;
}

const local = (phone: string) => phone.replace(/\D/g, "").slice(-10);

export function CallButton({ phone, name, showNumber }: { phone: string; name: string; showNumber?: boolean }) {
  if (!phone) return null;
  return (
    <Button nativeButton={false} variant="outline" size={showNumber ? "default" : "icon"} aria-label={`Call ${name}`} title={`Call ${name}, ${phone}`} render={<a href={`tel:+91${local(phone)}`} />}>
      <Phone />{showNumber && <span className="tabular-nums">{phone}</span>}
    </Button>
  );
}

export function WhatsAppButton({ phone, name, showLabel }: { phone: string; name: string; showLabel?: boolean }) {
  if (!phone) return null;
  return (
    <Button nativeButton={false} variant="outline" size={showLabel ? "default" : "icon"} aria-label={`WhatsApp ${name}`} title={`WhatsApp ${name}`} render={<a href={`https://wa.me/91${local(phone)}`} target="_blank" rel="noreferrer" />}>
      <MessageCircle />{showLabel && "WhatsApp"}
    </Button>
  );
}

/** Radio buttons drawn as equal boxes, so no answer looks preferred. */
export function ChoiceBoxes({ name, options, defaultValue, legend, hint, required, className }: { name: string; options: Choice[]; defaultValue?: string; legend: string; hint?: string; required?: boolean; className?: string }) {
  return (
    <fieldset className={cn("grid content-start gap-1.5", className)}>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex gap-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border border-input px-3 text-center text-sm transition-colors has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:min-h-9">
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} required={required} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}
