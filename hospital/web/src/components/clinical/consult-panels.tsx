"use client";

import { useState } from "react";
import { Copy, LayoutTemplate } from "lucide-react";
import { toast } from "sonner";
import { saveTemplate } from "@/actions/consult";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { date } from "@/lib/format";
import type { Consultation, RxItem, RxTemplate } from "@/lib/types";
import { useAct } from "./act";
import { itemLine, RxList } from "./rx-editor";
import { ClinicalSheet } from "./sheet";

export function PastVisits({ past, onCopy }: { past: Consultation[]; onCopy?: (items: RxItem[]) => void }) {
  if (!past.length) return <p className="text-sm text-muted-foreground">No signed visits before this one.</p>;
  return (
    <ul className="divide-y">
      {past.map((c) => (
        <li key={c._id} className="py-3.5 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{date(c.date)}</span><span className="truncate text-sm text-muted-foreground">{c.doctor.name}</span></div>
          {c.diagnoses.length > 0 && <p className="mt-0.5 text-sm font-medium">{c.diagnoses.join(", ")}</p>}
          {c.complaint && <p className="mt-0.5 text-sm text-muted-foreground">{c.complaint}</p>}
          {c.items.length > 0 && <div className="mt-2 rounded-lg bg-raised p-3"><RxList items={c.items} /></div>}
          {onCopy && c.items.length > 0 && <Button type="button" variant="outline" size="lg" className="mt-2" onClick={() => onCopy(c.items)}><Copy />Copy these medicines</Button>}
        </li>
      ))}
    </ul>
  );
}

export type TemplateContent = Pick<RxTemplate, "diagnoses" | "items" | "advice">;

/** The doctor's own templates, applied in one tap. What is on screen can be kept as a new one. */
export function TemplatePicker({ templates, current, onApply }: { templates: RxTemplate[]; current: TemplateContent; onApply: (template: TemplateContent) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [added, setAdded] = useState<RxTemplate[]>([]);
  const { pending, error, setError, act } = useAct();
  const all = [...added, ...templates.filter((t) => !added.some((a) => a._id === t._id))];
  const keep = () => {
    if (!name.trim()) return setError("Give the template a name.");
    act(() => saveTemplate(null, { name: name.trim(), ...current }), (saved) => {
      setAdded([saved, ...added]);
      setName("");
      toast.success("Template saved");
    });
  };
  return (
    <>
      <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}><LayoutTemplate />Templates</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Your templates" description="Adds to what is already written. You can change everything before signing." error={error}>
        {!all.length && <p className="text-sm text-muted-foreground">You have no templates yet. Write a prescription, then save it here to use again.</p>}
        {all.length > 0 && (
          <ul className="divide-y">
            {all.map((t) => (
              <li key={t._id} className="flex items-center gap-3 py-3 first:pt-0">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">{t.name}</p>
                  {t.items.map((i, x) => <p key={x} className="text-sm text-muted-foreground">{i.name}, {itemLine(i)}</p>)}
                  {!t.items.length && <p className="text-sm text-muted-foreground">{t.diagnoses.join(", ") || "Advice only"}</p>}
                </div>
                <Button type="button" size="lg" className="px-5" onClick={() => { onApply(t); setOpen(false); }}>Apply</Button>
              </li>
            ))}
          </ul>
        )}
        {(current.items.length > 0 || current.advice) && (
          <div className="grid gap-2 border-t pt-4">
            <label htmlFor="template-name" className="text-sm font-medium">Keep this prescription as a template</label>
            <div className="flex gap-2">
              <Input id="template-name" value={name} maxLength={80} placeholder="Template name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); keep(); } }} className="h-11" />
              <Button type="button" variant="outline" size="lg" disabled={pending} onClick={keep}>{pending ? "Saving" : "Save"}</Button>
            </div>
          </div>
        )}
      </ClinicalSheet>
    </>
  );
}
