"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { saveExam } from "@/actions/desk-exams";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EXAM_KINDS, type ExamDetail, type ExamKind, type InstitutionType } from "@/lib/types";
import { newKey } from "./key";
import { CheckLine, Chips, Choice, options, type Option } from "./shared";

export type ExamChoices = { type: InstitutionType; sections: Option[]; scales: (Option & { isDefault: boolean })[]; earlier: Option[] };

const KINDS: Record<InstitutionType, ExamKind[]> = { school: ["unit_test", "periodic", "half_yearly", "annual"], college: ["internal", "semester_end"] };

function Weights({ exam, earlier }: { exam?: ExamDetail; earlier: Option[] }) {
  const [rows, setRows] = useState(() => exam?.components.map((c) => ({ id: c.exam._id, exam: c.exam._id, weight: String(c.weight) })) ?? []);
  const change = (id: string, part: Partial<(typeof rows)[number]>) => setRows((now) => now.map((r) => (r.id === id ? { ...r, ...part } : r)));
  const own = 100 - rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);
  if (!earlier.length) return null;
  return (
    <div className="grid gap-2">
      <input type="hidden" name="components" value={JSON.stringify(rows.map(({ exam: id, weight }) => ({ exam: id, weight })))} />
      <p className="text-sm font-medium">Earlier exams counted in this result</p>
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <NativeSelect aria-label="Earlier exam" value={r.exam} onChange={(e) => change(r.id, { exam: e.target.value })} className="min-w-0 flex-1 [&>select]:h-9">
            <NativeSelectOption value="">Choose an exam</NativeSelectOption>
            {earlier.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
          </NativeSelect>
          <Input aria-label="Weight in percent" type="number" min={1} max={99} value={r.weight} onChange={(e) => change(r.id, { weight: e.target.value })} className="h-9 w-20 text-right" />
          <span className="text-sm text-muted-foreground">%</span>
          <Button type="button" variant="ghost" size="icon-lg" aria-label="Remove" onClick={() => setRows((now) => now.filter((x) => x.id !== r.id))}><X /></Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => setRows((now) => [...now, { id: newKey(), exam: "", weight: "20" }])}><Plus />Add earlier exam</Button>
        <p className={`text-sm tabular-nums ${own <= 0 ? "text-destructive" : "text-muted-foreground"}`}>This exam counts {own}%</p>
      </div>
    </div>
  );
}

export function ExamForm({ exam, trigger, choices }: { exam?: ExamDetail; trigger: React.ReactElement; choices: ExamChoices }) {
  const mode = !exam ? "create" : exam.status === "draft" ? "draft" : "open";
  return (
    <FormDialog wide trigger={trigger} title={exam ? `Edit ${exam.name}` : "New exam"} description={mode === "open" ? "Sections and weights are fixed once marks entry opens." : "A paper is made for every subject in the sections you choose."} action={saveExam.bind(null, exam?._id ?? null, mode)} submitLabel={exam ? "Save" : "Create exam"} successMessage={exam ? "Exam saved" : "Exam created"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={exam?.name} placeholder={choices.type === "college" ? "Semester end 2026" : "Half-yearly 2026"} required maxLength={80} className="h-9" /></FormField>
        {mode !== "open" && <FormField label="Type" name="kind"><Choice name="kind" defaultValue={exam?.kind ?? KINDS[choices.type][0]} options={options(exam ? EXAM_KINDS : KINDS[choices.type])} /></FormField>}
        <FormField label="First day" name="startDate"><Input id="startDate" name="startDate" type="date" defaultValue={exam?.startDate} required className="h-9" /></FormField>
        <FormField label="Last day" name="endDate"><Input id="endDate" name="endDate" type="date" defaultValue={exam?.endDate} required className="h-9" /></FormField>
      </div>
      {mode !== "open" && (
        <>
          <div>
            <p className="mb-1.5 text-sm font-medium">Sections</p>
            <Chips name="sections" options={choices.sections} chosen={exam?.sections.map((s) => s._id)} />
            {!choices.sections.length && <p className="text-sm text-muted-foreground">No sections this year. Add them in Setup first.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Grading scale" name="scale"><Choice name="scale" required defaultValue={exam?.scale._id ?? choices.scales.find((s) => s.isDefault)?.value ?? choices.scales[0]?.value} options={choices.scales} /></FormField>
            {mode === "create" && <FormField label="Theory marks out of" name="defaultMaxTheory"><Input id="defaultMaxTheory" name="defaultMaxTheory" type="number" min={1} max={1000} defaultValue={80} required className="h-9" /></FormField>}
            {mode === "create" && <FormField label="Internal marks out of" name="defaultMaxInternal"><Input id="defaultMaxInternal" name="defaultMaxInternal" type="number" min={0} max={1000} defaultValue={20} required className="h-9" /></FormField>}
          </div>
          <CheckLine name="passSeparately" defaultChecked={exam?.passSeparately}>Students must pass theory and internal separately</CheckLine>
          <Weights exam={exam} earlier={choices.earlier.filter((o) => o.value !== exam?._id)} />
        </>
      )}
    </FormDialog>
  );
}
