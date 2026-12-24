"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Phone } from "lucide-react";
import { sendPublicEnquiry } from "@/actions/desk-enquiries";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { PublicEnquiryForm } from "@/lib/types";
import { CheckField, fromRefs, SelectField, TextField } from "./fields";

export function EnquireForm({ slug, form: info }: { slug: string; form: PublicEnquiryForm }) {
  const [sent, setSent] = useState<{ number: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const done = useRef<HTMLHeadingElement>(null);
  const college = info.institution.type === "college";

  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    start(async () => {
      const result = await sendPublicEnquiry(slug, form);
      if (!result.success || !result.data) return setError(result.message ?? "Could not send. Try again.");
      setSent({ number: result.data.number, name: String(form.get("studentName")) });
      window.scrollTo({ top: 0 });
    });
  };

  if (sent)
    return (
      <div className="py-6">
        <span className="grid size-12 place-items-center rounded-full bg-success/12 text-success"><Check className="size-6" /></span>
        <h2 ref={done} tabIndex={-1} className="mt-4 text-xl font-semibold outline-none">Thank you. We have {sent.name}&apos;s enquiry.</h2>
        <p className="mt-2 text-muted-foreground">Your number is <span className="font-display font-semibold text-foreground tabular-nums">{sent.number}</span>. Keep it for the call from the admission office.</p>
        {info.institution.phone && <Button nativeButton={false} variant="outline" size="lg" className="mt-6" render={<a href={`tel:${info.institution.phone.replace(/[^\d+]/g, "")}`} />}><Phone />{info.institution.phone}</Button>}
      </div>
    );

  return (
    <form onSubmit={submit} className="grid gap-5">
      <TextField label="Student's name" name="studentName" required maxLength={120} autoComplete="off" />
      <SelectField label={college ? "Course or semester" : "Class"} name="level" required placeholder={college ? "Choose a semester" : "Choose a class"} options={fromRefs(info.levels)} />
      <TextField label="Your name" name="guardianName" required maxLength={120} autoComplete="name" hint="Parent or guardian" />
      <TextField label="Mobile number" name="phone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" title="10 digit mobile number" maxLength={10} required autoComplete="tel-national" hint="10 digits. The office calls on this number." />
      <details className="group rounded-lg border border-(color:--rule) px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Add more details (optional)</summary>
        <div className="grid gap-4 pt-1 pb-4">
          <TextField label="Email" name="email" type="email" autoComplete="email" />
          <TextField label={college ? "Last school or college" : "Present school"} name="previousSchool" maxLength={160} />
          <FormField label="Anything you want to ask" name="message"><Textarea id="message" name="message" rows={3} maxLength={1000} /></FormField>
        </div>
      </details>
      <div aria-hidden className="absolute -left-[9999px]"><label htmlFor="website">Leave this empty</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <CheckField name="consent" label={`I agree that ${info.institution.name} may use these details to contact me about admission.`} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="h-12 w-full text-base">{pending ? "Sending" : "Send enquiry"}</Button>
    </form>
  );
}
