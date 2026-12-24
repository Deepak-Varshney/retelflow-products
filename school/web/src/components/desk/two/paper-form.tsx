import { savePaper } from "@/actions/desk-exams";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExamDetail, ExamPaper } from "@/lib/types";
import { Chips } from "./shared";

/** Date, time, room and marks of one paper. The date and time can be copied to the same subject in other sections. */
export function PaperForm({ exam, paper }: { exam: ExamDetail; paper: ExamPaper }) {
  const same = exam.items.filter((p) => p._id !== paper._id && p.subject.name === paper.subject.name);
  return (
    <FormDialog trigger={<Button variant="ghost" size="sm">Edit</Button>} title={`${paper.subject.name}, ${paper.section.label}`} action={savePaper.bind(null, exam._id, paper._id)} submitLabel="Save paper" successMessage="Paper saved">
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Date" name="date"><Input id="date" name="date" type="date" min={exam.startDate} max={exam.endDate} defaultValue={paper.date ?? ""} className="h-9" /></FormField>
        <FormField label="Room" name="room"><Input id="room" name="room" defaultValue={paper.room} maxLength={40} className="h-9" /></FormField>
        <FormField label="Starts" name="startTime"><Input id="startTime" name="startTime" type="time" defaultValue={paper.startTime} className="h-9" /></FormField>
        <FormField label="Ends" name="endTime"><Input id="endTime" name="endTime" type="time" defaultValue={paper.endTime} className="h-9" /></FormField>
        <FormField label="Theory marks out of" name="maxTheory"><Input id="maxTheory" name="maxTheory" type="number" min={1} max={1000} defaultValue={paper.maxTheory} required className="h-9" /></FormField>
        <FormField label="Internal marks out of" name="maxInternal"><Input id="maxInternal" name="maxInternal" type="number" min={0} max={1000} defaultValue={paper.maxInternal} required className="h-9" /></FormField>
      </div>
      {same.length > 0 && (
        <div>
          <p className="mb-1.5 text-sm font-medium">Use this date and time for {paper.subject.name} in</p>
          <Chips name="also" options={same.map((p) => ({ value: p._id, label: p.section.label }))} />
        </div>
      )}
    </FormDialog>
  );
}
