"use client";

import { useState } from "react";
import { LayoutTemplate, Plus } from "lucide-react";
import { toast } from "sonner";
import { deleteTemplate, saveTemplate, type TemplateFields } from "@/actions/consult";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { EmptyState, FormField, PageHeader } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RxTemplate } from "@/lib/types";
import { safely, useAct, useUnsaved } from "./act";
import { TagInput } from "./allergy-sheet";
import { RxEditor, RxList } from "./rx-editor";
import { ClinicalSheet } from "./sheet";

const NEW: TemplateFields = { name: "", diagnoses: [], items: [], advice: "" };

export function Templates({ templates }: { templates: RxTemplate[] }) {
  const [editing, setEditing] = useState<{ id: string | null; fields: TemplateFields } | null>(null);
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const { pending, error, setError, act } = useAct();
  useUnsaved(touched);
  const start = (t: RxTemplate | null) => {
    const id = t?._id ?? null;
    // Reopening the same one keeps what was typed.
    if (!editing || !touched || editing.id !== id) {
      setEditing({ id, fields: t ? { name: t.name, diagnoses: t.diagnoses, items: t.items, advice: t.advice } : NEW });
      setTouched(false);
    }
    setError("");
    setOpen(true);
  };
  const put = (part: Partial<TemplateFields>) => {
    if (!editing) return;
    setTouched(true);
    setEditing({ ...editing, fields: { ...editing.fields, ...part } });
  };
  const save = () => {
    if (!editing) return;
    if (!editing.fields.name.trim()) return setError("Give the template a name.");
    act(() => saveTemplate(editing.id, { ...editing.fields, name: editing.fields.name.trim() }), () => {
      toast.success("Template saved");
      setTouched(false);
      setEditing(null);
      setOpen(false);
    });
  };

  return (
    <>
      <PageHeader title="Prescription templates" description="Your own prescriptions, ready to apply during a visit. Only you see them.">
        {templates.length > 0 && <Button size="lg" onClick={() => start(null)}><Plus />New template</Button>}
      </PageHeader>
      {!templates.length && <EmptyState icon={LayoutTemplate} title="No templates yet" text="Save the prescriptions you write often, then apply one in a tap."><Button size="lg" onClick={() => start(null)}><Plus />New template</Button></EmptyState>}
      <ul className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {templates.map((t) => (
          <li key={t._id} className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-bold break-words">{t.name}</h2>
            {t.diagnoses.length > 0 && <p className="text-sm text-muted-foreground">{t.diagnoses.join(", ")}</p>}
            <div className="mt-3"><RxList items={t.items} /></div>
            {t.advice && <p className="mt-2 border-t pt-2 text-sm whitespace-pre-line">{t.advice}</p>}
            <div className="mt-3 flex gap-2">
              <Button variant="outline" size="lg" className="flex-1" onClick={() => start(t)}>Edit</Button>
              <ConfirmButton variant="destructive" size="lg" label="Delete" title={`Delete ${t.name}?`} text="Prescriptions already written with it do not change." successMessage="Template deleted" action={() => safely(() => deleteTemplate(t._id))} />
            </div>
          </li>
        ))}
      </ul>
      <ClinicalSheet open={open} onOpenChange={setOpen} wide title={editing?.id ? "Edit template" : "New template"} error={error} pending={pending} submitLabel="Save template" onSubmit={save}>
        {editing && (
          <>
            <FormField label="Name" name="t-name"><Input id="t-name" value={editing.fields.name} maxLength={80} onChange={(e) => put({ name: e.target.value })} className="h-11" /></FormField>
            <FormField label="Diagnosis" name="t-diagnosis"><TagInput id="t-diagnosis" values={editing.fields.diagnoses} onChange={(diagnoses) => put({ diagnoses })} placeholder="Type a diagnosis" /></FormField>
            <div className="grid gap-1.5"><p className="text-sm font-medium">Medicines</p><RxEditor items={editing.fields.items} onChange={(items) => put({ items })} /></div>
            <FormField label="Advice" name="t-advice"><Textarea id="t-advice" rows={3} maxLength={2000} value={editing.fields.advice} onChange={(e) => put({ advice: e.target.value })} /></FormField>
          </>
        )}
      </ClinicalSheet>
    </>
  );
}
