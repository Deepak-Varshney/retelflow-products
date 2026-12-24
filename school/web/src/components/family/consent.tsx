"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { saveConsent } from "@/actions/family";
import { SlideTabs } from "@/components/mobile/slide-tabs";
import { attempt } from "@/components/mobile/client";
import { date } from "@/lib/format";
import type { ConsentState } from "@/lib/types";

const OPTIONS = [{ value: "given", label: "Allow" }, { value: "refused", label: "Do not allow" }];

/** Two equal choices. Saying no never affects admission, attendance or results, and the screen says so. */
export function Consent({ student, dataConsent, apaarConsent, by, at }: { student: string; dataConsent: ConsentState; apaarConsent: ConsentState; by: string; at: string | null }) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-[1.05rem] font-semibold">Your permission</h2>
      <p className="mt-1 text-sm text-muted-foreground">Your choice does not affect admission, attendance or results. You can change it at any time.</p>
      <Choice student={student} name="dataConsent" value={dataConsent} title="School records" text="The school keeps and uses this record to teach your child and keep them safe." foot={dataConsent !== "not_asked" && by ? `Recorded from ${by}${at ? ` on ${date(at)}` : ""}.` : undefined} />
      <Choice student={student} name="apaarConsent" value={apaarConsent} title="APAAR ID" text="A national student ID that holds academic records. If you do not allow it, the school removes any APAAR ID it has saved here." />
    </section>
  );
}

function Choice({ student, name, value, title, text, foot }: { student: string; name: "dataConsent" | "apaarConsent"; value: ConsentState; title: string; text: string; foot?: string }) {
  const [pending, start] = useTransition();
  const [shown, show] = useOptimistic(value);
  const choose = (next: string) => {
    if (next === shown) return;
    start(async () => {
      show(next as ConsentState);
      const result = await attempt(() => saveConsent(student, { [name]: next }));
      if (result.success) toast.success("Your choice is saved");
      else toast.error(result.message ?? "Not saved. Try again.");
    });
  };
  return (
    <div className="mt-4 border-t border-rule pt-4">
      <h3 className="text-[0.9375rem] font-semibold">{title}</h3>
      <p className="mt-0.5 mb-2.5 text-sm text-muted-foreground">{text}</p>
      <SlideTabs label={title} value={shown === "not_asked" ? null : shown} options={OPTIONS} onChange={choose} disabled={pending} />
      {foot && <p className="mt-2 text-[0.8125rem] text-muted-foreground">{foot}</p>}
    </div>
  );
}
