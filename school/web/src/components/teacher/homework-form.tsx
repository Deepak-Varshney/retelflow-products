"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { createHomework, updateHomework } from "@/actions/teacher";
import { FormDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { ChoiceChip } from "@/components/mobile/chips";
import { newKey } from "@/components/mobile/client";
import { nearDay } from "@/components/mobile/say";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addDays } from "@/lib/format";
import type { HomeworkItem, TeacherHome } from "@/lib/types";

function DueField({ today, days, value }: { today: string; days: string[]; value?: string }) {
  const [due, setDue] = useState(value ?? days[0]);
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Due</legend>
      <div className="flex flex-wrap gap-2">
        {days.map((day) => <ChoiceChip key={day} type="radio" name="dueChoice" checked={due === day} onChange={() => setDue(day)}>{nearDay(day, today)}</ChoiceChip>)}
      </div>
      <Input type="date" name="dueOn" aria-label="Due date" value={due} min={value && value < today ? value : today} max={addDays(today, 180)} required onChange={(e) => setDue(e.target.value)} className="mt-1 h-11" />
    </fieldset>
  );
}

function TextFields({ item }: { item?: HomeworkItem }) {
  return (
    <>
      <FormField label="Homework" name="title"><Input id="title" name="title" required maxLength={150} defaultValue={item?.title} placeholder="Exercise 6.2, questions 1 to 8" className="h-11" autoComplete="off" /></FormField>
      <FormField label="Details" name="details" hint="Optional"><Textarea id="details" name="details" maxLength={2000} defaultValue={item?.details} /></FormField>
      <FormField label="Link" name="link" hint="Optional. A video or document, starting with https://"><Input id="link" name="link" type="url" inputMode="url" pattern="https?://.+" maxLength={500} defaultValue={item?.link} className="h-11" /></FormField>
    </>
  );
}

function NewFields({ teaches, today, days }: { teaches: TeacherHome["teaches"]; today: string; days: string[] }) {
  const [clientKey] = useState(newKey);
  const manySubjects = new Set(teaches.map((t) => t.subject.name)).size > 1;
  return (
    <>
      <input type="hidden" name="clientKey" value={clientKey} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">For{!manySubjects && ` (${teaches[0].subject.name})`}</legend>
        <div className="flex flex-wrap gap-2">
          {teaches.map((t, i) => (
            <ChoiceChip key={`${t.section._id}:${t.subject._id}`} type="checkbox" name="pairs" value={`${t.section._id}:${t.subject._id}`} defaultChecked={i === 0}>
              {manySubjects ? `${t.section.label}, ${t.subject.name}` : t.section.label}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <TextFields />
      <DueField today={today} days={days} />
    </>
  );
}

/** `days` are the next working days, the first one is preselected. */
export function NewHomework({ teaches, today, days }: { teaches: TeacherHome["teaches"]; today: string; days: string[] }) {
  return (
    <FormDialog trigger={<Button size="lg" className="px-4"><Plus />New homework</Button>} title="New homework" action={createHomework} submitLabel="Send" successMessage="Homework sent">
      <NewFields teaches={teaches} today={today} days={days} />
    </FormDialog>
  );
}

export function EditHomework({ item, today, days }: { item: HomeworkItem; today: string; days: string[] }) {
  return (
    <FormDialog trigger={<Button variant="outline"><Pencil />Edit</Button>} title="Edit homework" action={updateHomework.bind(null, item._id)}>
      <TextFields item={item} />
      <DueField today={today} days={days} value={item.dueOn} />
    </FormDialog>
  );
}
