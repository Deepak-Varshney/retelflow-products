"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { familyByPhone, type GuardianInput } from "@/actions/desk-students";
import { Button } from "@/components/ui/button";
import { GUARDIAN_RELATIONS } from "@/lib/types";
import { choices, SelectField, TextField } from "./fields";

export const emptyGuardian = (relation: GuardianInput["relation"] = "mother"): GuardianInput => ({ name: "", phone: "", email: "", occupation: "", relation, isPrimary: false });

type Family = Awaited<ReturnType<typeof familyByPhone>>;

/** One to four guardians, exactly one of them primary. A known phone number brings up the brothers and sisters. */
export function GuardianFields({ value, onChange, findSiblings, exclude }: { value: GuardianInput[]; onChange: (next: GuardianInput[]) => void; findSiblings?: boolean; exclude?: string }) {
  const change = (index: number, part: Partial<GuardianInput>) => onChange(value.map((g, i) => (i === index ? { ...g, ...part } : part.isPrimary ? { ...g, isPrimary: false } : g)));
  const remove = (index: number) => {
    const next = value.filter((_, i) => i !== index);
    if (!next.some((g) => g.isPrimary)) next[0] = { ...next[0], isPrimary: true };
    onChange(next);
  };
  return (
    <div className="grid gap-4">
      {value.map((g, i) => (
        <div key={i} className="grid gap-3 border-b border-(color:--rule) pb-4 last:border-b-0 last:pb-0 sm:grid-cols-6">
          <div className="sm:col-span-2">
            <PhoneField index={i} guardian={g} lookup={findSiblings} exclude={exclude} onChange={(phone) => change(i, { phone })} onName={(name) => change(i, { name })} />
          </div>
          <TextField label="Name" name={`g${i}-name`} value={g.name} onChange={(e) => change(i, { name: e.target.value })} required maxLength={120} fieldClass="sm:col-span-2" />
          <SelectField label="Relation" name={`g${i}-relation`} options={choices(GUARDIAN_RELATIONS)} value={g.relation} onChange={(e) => change(i, { relation: e.target.value as GuardianInput["relation"] })} fieldClass="sm:col-span-2" />
          <TextField label="Email" name={`g${i}-email`} type="email" value={g.email} onChange={(e) => change(i, { email: e.target.value })} fieldClass="sm:col-span-2" />
          <TextField label="Occupation" name={`g${i}-occupation`} value={g.occupation} onChange={(e) => change(i, { occupation: e.target.value })} maxLength={80} fieldClass="sm:col-span-2" />
          <div className="flex items-end justify-between gap-2 sm:col-span-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-9">
              <input type="radio" name="primary-guardian" checked={g.isPrimary} onChange={() => change(i, { isPrimary: true })} className="size-4 accent-(--primary)" />
              Gets messages first
            </label>
            {value.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${g.name || "this guardian"}`} onClick={() => remove(i)}><Trash2 /></Button>}
          </div>
        </div>
      ))}
      {value.length < 4 && <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange([...value, emptyGuardian(value.some((g) => g.relation === "mother") ? "father" : "mother")])}><Plus />Add another guardian</Button>}
    </div>
  );
}

function PhoneField({ index, guardian, lookup, exclude, onChange, onName }: { index: number; guardian: GuardianInput; lookup?: boolean; exclude?: string; onChange: (phone: string) => void; onName: (name: string) => void }) {
  const [found, setFound] = useState<{ phone: string; family: Family }>({ phone: "", family: null });
  const name = useRef(guardian.name);
  const fill = useRef(onName);
  useEffect(() => {
    name.current = guardian.name;
    fill.current = onName;
  });
  const phone = guardian.phone;

  useEffect(() => {
    if (!lookup || phone.length !== 10) return;
    let current = true;
    const timer = setTimeout(async () => {
      const family = await familyByPhone(phone).catch(() => null);
      if (!current) return;
      setFound({ phone, family });
      if (family && !name.current.trim()) fill.current(family.guardian);
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [phone, lookup]);

  const family = found.phone === phone ? found.family : null;
  const siblings = family?.children.filter((c) => c._id !== exclude) ?? [];
  return (
    <>
      <TextField label="Phone" name={`g${index}-phone`} type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" title="10 digit mobile number" maxLength={10} value={phone} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 10))} required />
      {siblings.length > 0 && (
        <p role="status" className="mt-1.5 rounded-md bg-(--marker)/25 px-2 py-1.5 text-xs">
          {family?.guardian} is already here for {siblings.map((c) => `${c.name}${c.section ? ` (${c.section})` : ""}`).join(", ")}. The children will be linked as a family.
        </p>
      )}
    </>
  );
}
