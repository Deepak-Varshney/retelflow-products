"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { assignTeacher } from "@/actions/desk-setup";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { StaffRef } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Choice } from "./fields";

/** Saves as soon as a teacher is chosen. */
export function TeacherSelect({ section, subject, name, teacher, teachers, editable }: { section: string; subject: string; name: string; teacher: StaffRef | null; teachers: Choice[]; editable: boolean }) {
  const [value, show] = useOptimistic(teacher?._id ?? "");
  const [pending, start] = useTransition();
  const people = teacher && !teachers.some((t) => t.value === teacher._id) ? [{ value: teacher._id, label: teacher.name }, ...teachers] : teachers;
  const change = (next: string) => start(async () => {
    show(next);
    const result = await assignTeacher(section, subject, next || null);
    if (!result.success) toast.error(result.message ?? "Could not save. Try again.");
  });
  return (
    <NativeSelect aria-label={`Teacher for ${name}`} value={value} disabled={!editable || pending} onChange={(e) => change(e.target.value)} className={cn("w-full sm:w-72 [&>select]:h-9", !value && "[&>select]:border-warning")}>
      <NativeSelectOption value="">No teacher yet</NativeSelectOption>
      {people.map((t) => <NativeSelectOption key={t.value} value={t.value}>{t.label}</NativeSelectOption>)}
    </NativeSelect>
  );
}
