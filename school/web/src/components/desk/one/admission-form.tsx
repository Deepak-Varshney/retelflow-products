"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { admitStudent, type GuardianInput, type StudentInput } from "@/actions/desk-students";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { date } from "@/lib/format";
import { FEE_CATEGORIES, GENDERS, SOCIAL_CATEGORIES, type EnquiryDetail, type InstitutionType, type Level, type Section, type Subject, TERMS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { choices, SelectField, TextField } from "./fields";
import { GuardianFields } from "./guardian-fields";

type Draft = Omit<StudentInput, "gender" | "rollNo" | "enquiry" | "electives"> & { gender: StudentInput["gender"] | ""; rollNo: string; level: string; electives: string[] };

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function startDraft(today: string, enquiry: EnquiryDetail | null): Draft {
  return {
    name: enquiry?.studentName ?? "",
    dob: enquiry?.dob ?? "",
    gender: enquiry?.gender ?? "",
    admittedOn: today,
    address: enquiry?.address ?? "",
    medicalNote: "",
    bloodGroup: "",
    previousSchool: enquiry?.previousSchool ?? "",
    socialCategory: "not_stated",
    feeCategory: "regular",
    penNumber: "",
    guardians: [{ name: enquiry?.guardianName ?? "", phone: enquiry?.phone.slice(-10) ?? "", email: enquiry?.email ?? "", occupation: "", relation: "mother", isPrimary: true }],
    level: enquiry?.level?._id ?? "",
    section: "",
    rollNo: "",
    electives: [],
    dataConsent: "not_asked",
  };
}

/** The office works through this form at the counter: Enter moves on, Ctrl+Enter saves, and a refresh loses nothing. */
export function AdmissionForm({ today, enquiry, type, levels, sections, subjects }: { today: string; enquiry: EnquiryDetail | null; type: InstitutionType; levels: Level[]; sections: Section[]; subjects: Subject[] }) {
  const router = useRouter();
  const terms = TERMS[type];
  const store = `admission:${enquiry?._id ?? "new"}`;
  const [draft, setDraft] = useState(() => startDraft(today, enquiry));
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const touched = useRef(false);

  // sessionStorage, so a child's details do not stay behind on a shared office computer.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(store);
        if (!saved) return;
        setDraft((base) => ({ ...base, ...JSON.parse(saved) }));
        setRestored(true);
      } catch {}
    });
    return () => clearTimeout(timer);
  }, [store]);
  useEffect(() => {
    if (!touched.current) return;
    try {
      sessionStorage.setItem(store, JSON.stringify(draft));
    } catch {}
  }, [draft, store]);

  const set = (part: Partial<Draft>) => {
    touched.current = true;
    setDraft((d) => ({ ...d, ...part }));
  };
  const forget = () => {
    touched.current = false;
    try {
      sessionStorage.removeItem(store);
    } catch {}
  };
  const text = (key: "name" | "dob" | "admittedOn" | "previousSchool" | "penNumber" | "rollNo") => ({ name: key, value: draft[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value }) });

  const open = sections.filter((s) => s.level._id === draft.level);
  const section = open.find((s) => s._id === draft.section);
  const electives = subjects.filter((s) => s.level._id === draft.level && s.elective && s.active);
  const primary = draft.guardians.find((g) => g.isPrimary);
  const parts = [
    { id: "part-student", title: "Student", done: Boolean(draft.name && draft.dob && draft.gender) },
    { id: "part-family", title: "Family", done: draft.guardians.every((g) => g.name && g.phone.length === 10) },
    { id: "part-class", title: `${terms.level} and consent`, done: Boolean(draft.section) && draft.dataConsent !== "not_asked" },
  ];

  const submit = () => {
    if (!draft.gender) return;
    const { rollNo, gender, electives: chosen, level: _, ...rest } = draft;
    const input: StudentInput = { ...rest, gender, ...(rollNo ? { rollNo: Number(rollNo) } : {}), ...(chosen.length ? { electives: chosen } : {}), ...(enquiry ? { enquiry: enquiry._id } : {}) };
    setError("");
    start(async () => {
      const result = await admitStudent(input);
      if (!result.success || !result.data) return setError(result.message ?? "Could not save. Try again.");
      forget();
      toast.success(`${result.data.name} is admitted, ${result.data.admissionNo}`);
      router.push(`/students/${result.data._id}?tab=family`);
    });
  };

  const keys = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter") return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      return form.current?.requestSubmit();
    }
    const target = e.target as HTMLElement;
    if (!target.matches("input, select")) return;
    e.preventDefault();
    const fields = [...(form.current?.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea, button[type=submit]") ?? [])].filter((el) => el.offsetParent !== null && el.tabIndex >= 0);
    const group = target instanceof HTMLInputElement && target.type === "radio" ? target.name : null;
    fields.slice(fields.indexOf(target) + 1).find((el) => !group || (el as HTMLInputElement).name !== group)?.focus();
  };

  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={keys} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {restored && (
          <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-2 text-sm">
            Your unfinished form is back.
            <Button type="button" variant="ghost" size="sm" onClick={() => { forget(); setDraft(startDraft(today, enquiry)); setRestored(false); }}>Start again</Button>
          </p>
        )}

        <Part id="part-student" number={1} title="Student">
          <div className="grid gap-4 sm:grid-cols-6">
            <TextField label="Full name" {...text("name")} required maxLength={120} autoFocus fieldClass="sm:col-span-4" autoComplete="off" />
            <TextField label="Date of birth" {...text("dob")} type="date" max={today} required fieldClass="sm:col-span-2" />
            <fieldset className="grid content-start sm:col-span-4">
              <legend className="mb-1.5 text-sm font-medium">Gender</legend>
              <Boxes name="gender" value={draft.gender} options={choices(GENDERS)} onChange={(gender) => set({ gender: gender as Draft["gender"] })} required />
            </fieldset>
            <TextField label="Admitted on" {...text("admittedOn")} type="date" required fieldClass="sm:col-span-2" />
            <SelectField label="Blood group" name="bloodGroup" value={draft.bloodGroup} onChange={(e) => set({ bloodGroup: e.target.value })} placeholder="Not known" options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} fieldClass="sm:col-span-2" />
            <TextField label="Previous school" {...text("previousSchool")} maxLength={160} fieldClass="sm:col-span-4" />
            <FormField label="Address" name="address" className="sm:col-span-3"><Textarea id="address" rows={2} maxLength={300} value={draft.address} onChange={(e) => set({ address: e.target.value })} /></FormField>
            <FormField label="Medical note" name="medicalNote" hint="Allergies or conditions a teacher must know" className="sm:col-span-3"><Textarea id="medicalNote" rows={2} maxLength={300} value={draft.medicalNote} onChange={(e) => set({ medicalNote: e.target.value })} /></FormField>
            <SelectField label="Fee category" name="feeCategory" value={draft.feeCategory} onChange={(e) => set({ feeCategory: e.target.value as Draft["feeCategory"] })} options={choices(FEE_CATEGORIES)} hint="Teachers do not see this" fieldClass="sm:col-span-2" />
            <SelectField label="Social category" name="socialCategory" value={draft.socialCategory} onChange={(e) => set({ socialCategory: e.target.value as Draft["socialCategory"] })} options={choices(SOCIAL_CATEGORIES)} hint="Teachers do not see this" fieldClass="sm:col-span-2" />
            <TextField label="PEN" {...text("penNumber")} inputMode="numeric" maxLength={20} hint="Permanent Education Number, if they have one" fieldClass="sm:col-span-2" />
          </div>
        </Part>

        <Part id="part-family" number={2} title="Family" text="Start with the phone number. A family that is already here is found for you.">
          <GuardianFields value={draft.guardians} onChange={(guardians: GuardianInput[]) => set({ guardians })} findSiblings />
        </Part>

        <Part id="part-class" number={3} title={`${terms.level} and consent`}>
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField label={terms.level} name="level" value={draft.level} required placeholder={`Choose ${terms.level.toLowerCase()}`} onChange={(e) => { const here = sections.filter((s) => s.level._id === e.target.value); set({ level: e.target.value, section: here.length === 1 ? here[0]._id : "", electives: [] }); }} options={levels.map((l) => ({ value: l._id, label: type === "college" ? `${l.programme.name}, ${l.name}` : l.name }))} />
            <SelectField label="Section" name="section" value={draft.section} required placeholder={draft.level ? (open.length ? "Choose section" : "No open section") : `Choose ${terms.level.toLowerCase()} first`} onChange={(e) => set({ section: e.target.value })} options={open.map((s) => ({ value: s._id, label: `${s.name}, ${s.strength} of ${s.capacity}` }))} />
            <TextField label={terms.rollNo} {...text("rollNo")} type="number" min={1} max={999} placeholder="Next free number" />
          </div>
          {section && section.strength >= section.capacity && <p className="mt-3 rounded-md bg-warning/12 px-3 py-2 text-sm text-warning">{section.label} is full, {section.strength} of {section.capacity}. You can still admit here.</p>}
          {draft.level && !open.length && <p className="mt-3 text-sm text-muted-foreground">Add a section for this {terms.level.toLowerCase()} in Academics first.</p>}
          {electives.length > 0 && (
            <fieldset className="mt-4">
              <legend className="mb-1.5 text-sm font-medium">Electives</legend>
              <div className="flex flex-wrap gap-2">
                {electives.map((s) => (
                  <label key={s._id} className="flex min-h-11 cursor-pointer items-center rounded-lg border border-input px-3 text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:min-h-9">
                    <input type="checkbox" className="sr-only" checked={draft.electives.includes(s._id)} onChange={(e) => set({ electives: e.target.checked ? [...draft.electives, s._id] : draft.electives.filter((x) => x !== s._id) })} />
                    {s.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset className="mt-5 border-t border-(color:--rule) pt-4">
            <legend className="float-left mb-1 w-full text-sm font-medium">May the {type} keep and use this student&apos;s details for education and safety?</legend>
            <p className="mb-3 text-xs text-muted-foreground">Ask {primary?.name || "the parent"} and record their answer. A refusal does not stop the admission.</p>
            <div className="max-w-md"><Boxes name="dataConsent" value={draft.dataConsent} options={[{ value: "given", label: "Allow" }, { value: "refused", label: "Do not allow" }, { value: "not_asked", label: "Ask later" }]} onChange={(value) => set({ dataConsent: value as Draft["dataConsent"] })} /></div>
          </fieldset>
        </Part>
      </fieldset>

      <aside className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 rounded-xl border bg-card p-3 shadow-lg lg:top-20 lg:bottom-auto lg:p-4 lg:shadow-none">
        <div className="hidden lg:block">
          <p className="font-display text-lg leading-snug font-semibold">{draft.name || "New student"}</p>
          <p className="text-sm text-muted-foreground">{section?.label ?? `No ${terms.level.toLowerCase()} yet`}{draft.dob && `, born ${date(draft.dob)}`}</p>
          <ol className="mt-4 grid gap-1">
            {parts.map((p, i) => (
              <li key={p.id}><Link href={`#${p.id}`} replace className="flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-muted"><span className={cn("grid size-5 place-items-center rounded-full border text-xs tabular-nums", p.done && "border-success bg-success/12 text-success")}>{p.done ? <Check className="size-3" /> : i + 1}</span>{p.title}</Link></li>
            ))}
          </ol>
        </div>
        {error && <p role="alert" className="mb-2 text-sm text-destructive lg:mt-3">{error}</p>}
        <Button type="submit" size="lg" disabled={pending} className="w-full lg:mt-4">{pending ? "Admitting" : "Admit student"}</Button>
        <p className="mt-3 hidden text-xs text-muted-foreground lg:block">Enter goes to the next box. Ctrl and Enter saves.</p>
      </aside>
    </form>
  );
}

function Part({ id, number, title, text, children }: { id: string; number: number; title: string; text?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border bg-card p-4 lg:p-5">
      <h2 className="text-base font-semibold"><span className="mr-2 text-muted-foreground tabular-nums">{number}</span>{title}</h2>
      {text && <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Boxes({ name, value, options, onChange, required }: { name: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; required?: boolean }) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <label key={o.value} className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border border-input px-2 text-center text-sm transition-colors has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:min-h-9">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} required={required} className="absolute inset-0 cursor-pointer opacity-0" />
          {o.label}
        </label>
      ))}
    </div>
  );
}
