import { copySections, deleteAcademic, saveLevel, saveProgramme, saveSection, saveSubject, saveYear } from "@/actions/desk-setup";
import { ConfirmButton, FormDialog } from "@/components/kit";
import { LEVEL_ASSESSMENTS, SECTION_STATUSES, SUBJECT_KINDS, TERMS, type AcademicYear, type InstitutionType, type Level, type Programme, type Section, type Subject } from "@/lib/types";
import { CheckField, choices, fromRefs, SelectField, TextField, type Choice } from "./fields";

type Trigger = { trigger: React.ReactElement };

export function YearForm({ year, last, trigger }: { year?: AcademicYear; last?: AcademicYear } & Trigger) {
  // The next year usually starts the day after the last one and runs twelve months.
  const from = last ? Number(last.endDate.slice(0, 4)) : null;
  return (
    <FormDialog trigger={trigger} title={year ? `Edit ${year.name}` : "Add an academic year"} action={saveYear.bind(null, year?._id ?? null)} submitLabel={year ? "Save" : "Add year"} successMessage={year ? "Saved" : "Year added"}>
      <TextField label="Name" name="name" required maxLength={20} placeholder="2027-28" defaultValue={year?.name ?? (from ? `${from}-${String((from + 1) % 100).padStart(2, "0")}` : "")} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Starts" name="startDate" type="date" required defaultValue={year?.startDate ?? (from ? `${from}-04-01` : "")} />
        <TextField label="Ends" name="endDate" type="date" required defaultValue={year?.endDate ?? (from ? `${from + 1}-03-31` : "")} />
      </div>
    </FormDialog>
  );
}

export function CopySections({ year, years, trigger }: { year: AcademicYear; years: AcademicYear[] } & Trigger) {
  return (
    <FormDialog trigger={trigger} title={`Copy sections into ${year.name}`} description="Names, rooms and seats are copied. Choose class teachers afterwards. Running it twice adds nothing twice." action={copySections.bind(null, year._id)} submitLabel="Copy sections">
      <SelectField label="From" name="fromYear" required options={fromRefs(years.filter((y) => y._id !== year._id))} />
    </FormDialog>
  );
}

export function ProgrammeForm({ programme, type, order, trigger }: { programme?: Programme; type: InstitutionType; order: number } & Trigger) {
  const word = TERMS[type].programme.toLowerCase();
  return (
    <FormDialog trigger={trigger} title={programme ? `Edit ${programme.name}` : `Add a ${word}`} action={saveProgramme.bind(null, programme?._id ?? null)} submitLabel={programme ? "Save" : `Add ${word}`}>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Name" name="name" required maxLength={80} placeholder={type === "college" ? "BCom" : "Primary"} defaultValue={programme?.name} fieldClass="col-span-2" />
        <TextField label="Short code" name="code" required maxLength={20} defaultValue={programme?.code} />
        <TextField label="Order" name="order" type="number" min={0} defaultValue={programme?.order ?? order} />
        {type === "college" && <TextField label="Department" name="department" maxLength={80} defaultValue={programme?.department} fieldClass="col-span-2" />}
      </div>
      <CheckField label="In use" name="active" defaultChecked={programme?.active ?? true} />
    </FormDialog>
  );
}

export function LevelForm({ level, programme, programmes, type, order, trigger }: { level?: Level; programme: string; programmes: Programme[]; type: InstitutionType; order: number } & Trigger) {
  const word = TERMS[type].level.toLowerCase();
  return (
    <FormDialog trigger={trigger} title={level ? `Edit ${level.name}` : `Add a ${word}`} action={saveLevel.bind(null, level?._id ?? null)} submitLabel={level ? "Save" : `Add ${word}`}>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Name" name="name" required maxLength={60} placeholder={type === "college" ? "Semester 1" : "Class 1"} defaultValue={level?.name} />
        <TextField label="Order" name="order" type="number" min={0} required defaultValue={level?.order ?? order} hint="Decides who is promoted where" />
        <SelectField label={TERMS[type].programme} name="programme" required options={fromRefs(programmes)} defaultValue={level?.programme._id ?? programme} />
        <SelectField label="Assessed by" name="assessment" options={LEVEL_ASSESSMENTS.map((a) => ({ value: a, label: a === "marks" ? "Marks and grades" : "Skills and remarks" }))} defaultValue={level?.assessment ?? "marks"} />
      </div>
      <div>
        <CheckField label={type === "college" ? "Last semester of the programme" : "Last class of the school"} hint="Students finish here and become alumni" name="isFinal" defaultChecked={level?.isFinal} />
        <CheckField label="Students can be held back" hint="Rules differ by state for the lower classes" name="repeatAllowed" defaultChecked={level?.repeatAllowed ?? true} />
      </div>
    </FormDialog>
  );
}

export function SectionForm({ section, year, levels, teachers, type, trigger }: { section?: Section; year: string; levels: Level[]; teachers: Choice[]; type: InstitutionType } & Trigger) {
  const lead = section?.classTeacher;
  const people = lead && !teachers.some((t) => t.value === lead._id) ? [{ value: lead._id, label: lead.name }, ...teachers] : teachers;
  return (
    <FormDialog trigger={trigger} title={section ? `Edit ${section.label}` : "Add a section"} action={saveSection.bind(null, section?._id ?? null)} submitLabel={section ? "Save" : "Add section"} successMessage={section ? "Saved" : "Section added"}>
      <input type="hidden" name="year" value={section?.year._id ?? year} />
      <div className="grid grid-cols-2 gap-4">
        <SelectField label={TERMS[type].level} name="level" required placeholder="Choose" options={levels.map((l) => ({ value: l._id, label: type === "college" ? `${l.programme.name}, ${l.name}` : l.name }))} defaultValue={section?.level._id} />
        <TextField label="Section name" name="name" required maxLength={20} placeholder="A" defaultValue={section?.name} />
        <SelectField label={TERMS[type].classTeacher} name="classTeacher" options={people} placeholder="Choose later" defaultValue={lead?._id ?? ""} fieldClass="col-span-2" />
        <TextField label="Room" name="room" maxLength={40} defaultValue={section?.room} />
        <TextField label="Seats" name="capacity" type="number" min={1} max={500} required defaultValue={section?.capacity ?? 40} />
        {section && <SelectField label="Status" name="status" options={choices(SECTION_STATUSES)} defaultValue={section.status} hint="Closing frees its teachers and rooms" fieldClass="col-span-2" />}
      </div>
    </FormDialog>
  );
}

export function SubjectForm({ subject, level, levels, type, order, trigger }: { subject?: Subject; level: string; levels: Level[]; type: InstitutionType; order: number } & Trigger) {
  return (
    <FormDialog trigger={trigger} title={subject ? `Edit ${subject.name}` : "Add a subject"} action={saveSubject.bind(null, subject?._id ?? null)} submitLabel={subject ? "Save" : "Add subject"} successMessage={subject ? "Saved" : "Subject added"}>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Name" name="name" required maxLength={80} defaultValue={subject?.name} fieldClass="col-span-2" />
        <SelectField label={TERMS[type].level} name="level" required options={levels.map((l) => ({ value: l._id, label: type === "college" ? `${l.programme.name}, ${l.name}` : l.name }))} defaultValue={subject?.level._id ?? level} />
        <SelectField label="Kind" name="kind" options={choices(SUBJECT_KINDS)} defaultValue={subject?.kind ?? "theory"} hint="Activities have no exam" />
        <TextField label="Code" name="code" maxLength={20} defaultValue={subject?.code} />
        <TextField label="Order" name="order" type="number" min={0} defaultValue={subject?.order ?? order} />
        {type === "college" && <TextField label="Credits" name="credits" type="number" min={0} max={40} step={0.5} defaultValue={subject?.credits ?? 4} />}
      </div>
      <div className="grid sm:grid-cols-2">
        <CheckField label="Elective" hint="Only students who choose it" name="elective" defaultChecked={subject?.elective} />
        <CheckField label="Taught now" name="active" defaultChecked={subject?.active ?? true} />
      </div>
    </FormDialog>
  );
}

export function DeleteAcademic({ kind, id, name }: { kind: Parameters<typeof deleteAcademic>[0]; id: string; name: string }) {
  return <ConfirmButton action={deleteAcademic.bind(null, kind, id)} label="Delete" variant="ghost" size="sm" className="text-destructive" title={`Delete ${name}?`} text="Only something that is not in use can be deleted." successMessage="Deleted" />;
}
