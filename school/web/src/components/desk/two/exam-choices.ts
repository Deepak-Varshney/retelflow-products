import { apiData } from "@/api/base";
import type { AcademicSetup, ExamRow, Institution } from "@/lib/types";
import type { ExamChoices } from "./exam-form";
import { sectionOptions } from "./filters";

/** What the exam form can pick from. Only published exams can be counted in a later one. */
export async function loadExamChoices(setup: AcademicSetup): Promise<ExamChoices> {
  const [institution, published] = await Promise.all([apiData<Institution | null>("/institution", null), apiData<ExamRow[]>("/exams", [], { status: "published" })]);
  return {
    type: institution?.type ?? "school",
    sections: sectionOptions(setup),
    scales: setup.scales.map((s) => ({ value: s._id, label: s.name, isDefault: s.isDefault })),
    earlier: published.map((e) => ({ value: e._id, label: e.name })),
  };
}
