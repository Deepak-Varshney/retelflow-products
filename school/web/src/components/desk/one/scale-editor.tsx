"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveScale } from "@/actions/desk-setup";
import { FormDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { GradingScale, InstitutionType } from "@/lib/types";
import { CheckField, TextField } from "./fields";

type Row = { key: number; grade: string; minPercent: string; point: string; label: string };

export function ScaleForm({ scale, type, trigger }: { scale?: GradingScale; type: InstitutionType; trigger: React.ReactElement }) {
  return (
    <FormDialog
      trigger={trigger}
      wide
      title={scale ? `Edit ${scale.name}` : "Add a grading scale"}
      description="A result gets the first grade whose lowest percentage it reaches."
      submitLabel={scale ? "Save" : "Add scale"}
      action={async (form) => {
        const all = (name: string) => form.getAll(name).map((v) => String(v).trim());
        const [grades, mins, points, labels] = [all("grade"), all("minPercent"), all("point"), all("gradeLabel")];
        const bands = grades.map((grade, i) => ({ grade, minPercent: Number(mins[i]), point: Number(points[i]) || 0, label: labels[i] ?? "" })).sort((a, b) => b.minPercent - a.minPercent);
        if (new Set(bands.map((b) => b.minPercent)).size !== bands.length) return { success: false, message: "Two grades start at the same percentage." };
        if (bands.at(-1)?.minPercent !== 0) return { success: false, message: "The lowest grade must start at 0, so every result gets a grade." };
        return saveScale(scale?._id ?? null, { name: String(form.get("scaleName") ?? "").trim(), passPercent: Number(form.get("passPercent")), bands, isDefault: form.has("isDefault") });
      }}
    >
      <Fields scale={scale} college={type === "college"} />
    </FormDialog>
  );
}

const START = [["A", "80"], ["B", "60"], ["C", "40"], ["D", "0"]];

function Fields({ scale, college }: { scale?: GradingScale; college: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => (scale ? scale.bands.map((b, key) => ({ key, grade: b.grade, minPercent: String(b.minPercent), point: String(b.point), label: b.label })) : START.map(([grade, minPercent], key) => ({ key, grade, minPercent, point: "0", label: "" }))));
  const cols = college ? "grid-cols-[1fr_1fr_1fr_2.75rem] sm:grid-cols-[5rem_7rem_6rem_minmax(0,1fr)_2.75rem]" : "grid-cols-[1fr_1fr_2.75rem] sm:grid-cols-[5rem_7rem_minmax(0,1fr)_2.75rem]";
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <TextField label="Name" name="scaleName" required maxLength={60} defaultValue={scale?.name} />
        <TextField label="Pass at %" name="passPercent" type="number" min={0} max={100} step={0.01} required defaultValue={scale?.passPercent ?? 33} />
      </div>
      <div>
        <div className={`hidden gap-2 pb-1 text-xs text-muted-foreground sm:grid ${cols}`}><span>Grade</span><span>From %</span>{college && <span>Point</span>}<span>Meaning</span><span /></div>
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li key={r.key} className={`grid items-center gap-2 max-sm:border-b max-sm:border-(color:--rule) max-sm:pb-2 ${cols}`}>
              <Input name="grade" aria-label="Grade" placeholder="Grade" required maxLength={6} defaultValue={r.grade} className="h-9" />
              <Input name="minPercent" aria-label={`Lowest percentage for ${r.grade || "this grade"}`} placeholder="From %" type="number" min={0} max={100} step={0.01} required defaultValue={r.minPercent} className="h-9" />
              {college ? <Input name="point" aria-label={`Point for ${r.grade || "this grade"}`} placeholder="Point" type="number" min={0} max={10} step={0.1} required defaultValue={r.point} className="h-9" /> : <input type="hidden" name="point" value={r.point} />}
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove grade ${r.grade}`} disabled={rows.length < 2} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} className="sm:order-last"><Trash2 /></Button>
              <Input name="gradeLabel" aria-label={`Meaning of ${r.grade || "this grade"}`} placeholder="Meaning, such as Excellent" maxLength={40} defaultValue={r.label} className="h-9 max-sm:col-span-full" />
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="mt-3" onClick={() => setRows([...rows, { key: Math.max(...rows.map((r) => r.key)) + 1, grade: "", minPercent: "", point: "0", label: "" }])}><Plus />Add a grade</Button>
      </div>
      <CheckField label="Use this for new exams" name="isDefault" defaultChecked={scale?.isDefault} />
    </>
  );
}
