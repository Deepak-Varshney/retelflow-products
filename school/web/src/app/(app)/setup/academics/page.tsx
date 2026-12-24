import type { Metadata } from "next";
import { Copy, Plus } from "lucide-react";
import { activateYear } from "@/actions/desk-setup";
import { CopySections, DeleteAcademic, LevelForm, ProgrammeForm, SectionForm, SubjectForm, YearForm } from "@/components/desk/one/academic-forms";
import { UrlSelect } from "@/components/desk/one/client";
import { activeStaff, getInstitution, getSetup, load } from "@/components/desk/one/data";
import { fromRefs, LinkButton, say } from "@/components/desk/one/fields";
import { ScaleForm } from "@/components/desk/one/scale-editor";
import { TeacherSelect } from "@/components/desk/one/teacher-select";
import { ConfirmButton, DataList, EmptyState, PageHeader, Panel, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Me, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { TERMS, type AcademicSetup, type InstitutionType, type Level, type TeachingAssignment } from "@/lib/types";

export const metadata: Metadata = { title: "Academics" };

type Part = { me: Me; setup: AcademicSetup; type: InstitutionType; query: Params };

export default async function AcademicsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("academics");
  const [query, institution] = await Promise.all([searchParams, getInstitution()]);
  const setup = await getSetup(query.year);
  const terms = TERMS[institution.type];
  const part = { me, setup, type: institution.type, query };
  const tabs = [
    { value: "years", label: "Years" },
    { value: "classes", label: `${terms.programmes} and ${terms.levels.toLowerCase()}` },
    { value: "sections", label: "Sections" },
    { value: "subjects", label: "Subjects" },
    { value: "teachers", label: "Teachers" },
    { value: "grading", label: "Grading" },
  ];
  return (
    <>
      <PageHeader title="Academics" description={setup.activeYear ? `${setup.activeYear.name} is running now` : "Add a year and make it active to begin"} />
      <Segmented name="tab" className="mb-4" options={tabs} />
      {query.tab === "classes" ? <Classes {...part} /> : query.tab === "sections" ? <Sections {...part} /> : query.tab === "subjects" ? <Subjects {...part} /> : query.tab === "teachers" ? <Teachers {...part} /> : query.tab === "grading" ? <Grading {...part} /> : <Years {...part} />}
    </>
  );
}

const Bar = ({ children }: { children: React.ReactNode }) => <div className="mb-3 flex flex-wrap items-center justify-between gap-2">{children}</div>;
const levelName = (type: InstitutionType, l: Level) => (type === "college" ? `${l.programme.name}, ${l.name}` : l.name);

function Years({ me, setup }: Part) {
  const create = can(me, "academics", "create");
  const last = [...setup.years].sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
  return (
    <>
      <Bar><p className="text-sm text-muted-foreground">One year runs at a time. Attendance, fees and exams go to that year.</p>{create && <YearForm last={last} trigger={<Button size="lg"><Plus />Add year</Button>} />}</Bar>
      {setup.years.length ? (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {setup.years.map((y) => (
            <li key={y._id} className="flex flex-wrap items-center justify-between gap-3 border-b border-(color:--rule) px-4 py-3 last:border-b-0 lg:px-5">
              <div><p className="flex items-center gap-2 font-medium tabular-nums">{y.name}<StatusBadge status={y.status}>{y.status === "active" ? "Running now" : say(y.status)}</StatusBadge></p><p className="text-sm text-muted-foreground">{date(y.startDate)} to {date(y.endDate)}</p></div>
              <div className="flex flex-wrap gap-2">
                {create && y.status !== "closed" && setup.years.length > 1 && <CopySections year={y} years={setup.years} trigger={<Button variant="outline"><Copy />Copy sections</Button>} />}
                {can(me, "academics", "update") && <YearForm year={y} trigger={<Button variant="ghost">Edit</Button>} />}
                {can(me, "academics", "update") && y.status !== "active" && <ConfirmButton action={activateYear.bind(null, y._id)} label="Make active" title={`Start ${y.name}?`} text={setup.activeYear ? `${setup.activeYear.name} closes. Promote its students first, so they have a section in the new year.` : "Everyday work goes to this year from now on."} confirmLabel={`Start ${y.name}`} successMessage={`${y.name} is running`} />}
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="rounded-xl border bg-card"><EmptyState title="No academic year yet" text="Everything else hangs on it, so add it first." /></div>}
    </>
  );
}

function Classes({ me, setup, type }: Part) {
  const terms = TERMS[type];
  const [create, update, remove] = [can(me, "academics", "create"), can(me, "academics", "update"), can(me, "academics", "delete")];
  return (
    <>
      <Bar><p className="text-sm text-muted-foreground">Listed in the order students move up.</p>{create && <ProgrammeForm type={type} order={setup.programmes.length + 1} trigger={<Button size="lg"><Plus />Add {terms.programme.toLowerCase()}</Button>} />}</Bar>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {setup.programmes.map((p) => {
          const levels = setup.levels.filter((l) => l.programme._id === p._id);
          return (
            <Panel key={p._id} flush title={<>{p.name}{p.department && <span className="ml-2 font-normal text-muted-foreground">{p.department}</span>}{!p.active && <StatusBadge status="inactive" className="ml-2">Not in use</StatusBadge>}</>} action={update && <span className="flex"><ProgrammeForm programme={p} type={type} order={p.order} trigger={<Button variant="ghost" size="sm">Edit</Button>} />{remove && !levels.length && <DeleteAcademic kind="programmes" id={p._id} name={p.name} />}</span>}>
              <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
                {levels.map((l) => (
                  <li key={l._id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-sm lg:px-5">
                    <span><span className="font-medium">{l.name}</span><span className="block text-xs text-muted-foreground">{[l.assessment === "descriptors" ? "Skills and remarks" : "Marks", l.isFinal && "Last", !l.repeatAllowed && "Nobody is held back"].filter(Boolean).join(", ")}</span></span>
                    <span className="flex">{update && <LevelForm level={l} programme={p._id} programmes={setup.programmes} type={type} order={l.order} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}{remove && <DeleteAcademic kind="levels" id={l._id} name={l.name} />}</span>
                  </li>
                ))}
                {create && <li className="px-3 py-2"><LevelForm programme={p._id} programmes={setup.programmes} type={type} order={Math.max(0, ...levels.map((l) => l.order)) + 1} trigger={<Button variant="ghost"><Plus />Add {terms.level.toLowerCase()}</Button>} /></li>}
              </ul>
            </Panel>
          );
        })}
      </div>
      {!setup.programmes.length && <div className="rounded-xl border bg-card"><EmptyState title={`No ${terms.programmes.toLowerCase()} yet`} text={type === "college" ? "Add each degree, then its semesters." : "Add stages such as Primary and Middle, then the classes inside them."} /></div>}
    </>
  );
}

async function Sections({ me, setup, type, query }: Part) {
  const teachers = fromRefs(await activeStaff(me, "teaching"));
  const year = setup.years.find((y) => y._id === query.year) ?? setup.activeYear ?? setup.years[0];
  if (!year) return <div className="rounded-xl border bg-card"><EmptyState title="Add an academic year first"><LinkButton href="/setup/academics">Open years</LinkButton></EmptyState></div>;
  const editable = can(me, "academics", "update") && year.status !== "closed";
  const actions = (s: AcademicSetup["sections"][number]) => editable && <span className="flex justify-end"><SectionForm section={s} year={year._id} levels={setup.levels} teachers={teachers} type={type} trigger={<Button variant="ghost" size="sm">Edit</Button>} />{can(me, "academics", "delete") && !s.strength && <DeleteAcademic kind="sections" id={s._id} name={s.label} />}</span>;
  return (
    <>
      <Bar><UrlSelect name="year" label="Year" value={year._id} options={fromRefs(setup.years)} />{can(me, "academics", "create") && year.status !== "closed" && setup.levels.length > 0 && <SectionForm year={year._id} levels={setup.levels} teachers={teachers} type={type} trigger={<Button size="lg"><Plus />Add section</Button>} />}</Bar>
      <DataList
        rows={setup.sections}
        empty={<EmptyState title={`No sections in ${year.name}`} text={setup.levels.length ? "Add them one by one, or copy last year's from the Years tab." : `Add ${TERMS[type].levels.toLowerCase()} first.`} />}
        columns={[
          { key: "label", label: "Section", render: (s) => <span className="font-medium">{s.label}</span> },
          { key: "lead", label: TERMS[type].classTeacher, render: (s) => s.classTeacher?.name ?? <span className="text-warning">Not chosen</span> },
          { key: "room", label: "Room", render: (s) => s.room || "-" },
          { key: "seats", label: "Students", align: "right", render: (s) => <span className={s.strength > s.capacity ? "font-medium text-warning" : undefined}>{s.strength} of {s.capacity}</span> },
          { key: "status", label: "Status", render: (s) => <StatusBadge status={s.status} /> },
          { key: "edit", label: "", align: "right", render: actions },
        ]}
        card={(s) => <div><div className="flex items-center justify-between gap-3"><p className="font-medium">{s.label}</p><p className="text-sm tabular-nums">{s.strength} of {s.capacity}</p></div><div className="flex items-center justify-between gap-3"><p className="min-w-0 truncate text-sm text-muted-foreground">{s.classTeacher?.name ?? "No class teacher"}{s.status === "closed" && ", closed"}</p>{actions(s)}</div></div>}
      />
    </>
  );
}

function Subjects({ me, setup, type, query }: Part) {
  const level = setup.levels.find((l) => l._id === query.level) ?? setup.levels[0];
  if (!level) return <div className="rounded-xl border bg-card"><EmptyState title={`Add ${TERMS[type].levels.toLowerCase()} first`}><LinkButton href="/setup/academics?tab=classes">Open {TERMS[type].levels.toLowerCase()}</LinkButton></EmptyState></div>;
  const rows = setup.subjects.filter((s) => s.level._id === level._id).sort((a, b) => a.order - b.order);
  const credits = rows.filter((s) => s.active && !s.elective).reduce((n, s) => n + s.credits, 0);
  const actions = (s: (typeof rows)[number]) => <span className="flex justify-end">{can(me, "academics", "update") && <SubjectForm subject={s} level={level._id} levels={setup.levels} type={type} order={s.order} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}{can(me, "academics", "delete") && <DeleteAcademic kind="subjects" id={s._id} name={s.name} />}</span>;
  return (
    <>
      <Bar><UrlSelect name="level" label={TERMS[type].level} value={level._id} options={setup.levels.map((l) => ({ value: l._id, label: levelName(type, l) }))} />{can(me, "academics", "create") && <SubjectForm level={level._id} levels={setup.levels} type={type} order={Math.max(0, ...rows.map((s) => s.order)) + 1} trigger={<Button size="lg"><Plus />Add subject</Button>} />}</Bar>
      <DataList
        rows={rows}
        empty={<EmptyState title={`No subjects in ${level.name}`} text="Teachers, the timetable and exams all start from this list." />}
        columns={[
          { key: "name", label: "Subject", render: (s) => <span className="font-medium">{s.name}{s.code && <span className="ml-2 font-normal text-muted-foreground">{s.code}</span>}</span> },
          { key: "kind", label: "Kind", render: (s) => say(s.kind) },
          { key: "elective", label: "Taken by", render: (s) => (s.elective ? "Those who choose it" : "Everyone") },
          ...(type === "college" ? [{ key: "credits", label: "Credits", align: "right" as const, render: (s: (typeof rows)[number]) => s.credits }] : []),
          { key: "active", label: "Status", render: (s) => <StatusBadge status={s.active ? "active" : "inactive"}>{s.active ? "Taught" : "Stopped"}</StatusBadge> },
          { key: "edit", label: "", align: "right", render: actions },
        ]}
        card={(s) => <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="font-medium">{s.name}</p><p className="text-sm text-muted-foreground">{[say(s.kind), s.elective && "elective", type === "college" && `${s.credits} credits`, !s.active && "stopped"].filter(Boolean).join(", ")}</p></div>{actions(s)}</div>}
      />
      {type === "college" && rows.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{credits} credits without electives.</p>}
    </>
  );
}

async function Teachers({ me, setup, type, query }: Part) {
  const open = setup.sections.filter((s) => s.status === "active");
  const section = open.find((s) => s._id === query.section) ?? open[0];
  if (!section) return <div className="rounded-xl border bg-card"><EmptyState title="Add sections first"><LinkButton href="/setup/academics?tab=sections">Open sections</LinkButton></EmptyState></div>;
  const [assignments, staff] = await Promise.all([load<TeachingAssignment[]>("/academics/assignments", { section: section._id }), activeStaff(me, "teaching")]);
  const subjects = setup.subjects.filter((s) => s.active && s.level._id === section.level._id).sort((a, b) => a.order - b.order);
  const editable = can(me, "academics", "update");
  const missing = subjects.filter((s) => !assignments.some((a) => a.subject._id === s._id)).length;
  return (
    <>
      <Bar><UrlSelect name="section" label="Section" value={section._id} options={fromRefs(open)} /><p className="text-sm text-muted-foreground">{TERMS[type].classTeacher}: {section.classTeacher?.name ?? "not chosen"}{missing > 0 && <span className="text-warning">. {missing} {missing === 1 ? "subject has" : "subjects have"} no teacher</span>}</p></Bar>
      {subjects.length ? (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {subjects.map((s) => (
            <li key={s._id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-(color:--rule) px-4 py-2 last:border-b-0 lg:px-5">
              <span className="text-sm font-medium">{s.name}{s.elective && <span className="ml-2 font-normal text-muted-foreground">Elective</span>}</span>
              <TeacherSelect section={section._id} subject={s._id} name={s.name} teacher={assignments.find((a) => a.subject._id === s._id)?.teacher ?? null} teachers={fromRefs(staff)} editable={editable} />
            </li>
          ))}
        </ul>
      ) : <div className="rounded-xl border bg-card"><EmptyState title={`${section.level.name} has no subjects yet`}><LinkButton href={`/setup/academics?tab=subjects&level=${section.level._id}`}>Add subjects</LinkButton></EmptyState></div>}
      <p className="mt-3 text-sm text-muted-foreground">Lessons already in the timetable keep their teacher until you change them there.</p>
    </>
  );
}

function Grading({ me, setup, type }: Part) {
  return (
    <>
      <Bar><p className="text-sm text-muted-foreground">Check the bands with your {type === "college" ? "university" : "board"} before publishing results.</p>{can(me, "academics", "create") && <ScaleForm type={type} trigger={<Button size="lg"><Plus />Add scale</Button>} />}</Bar>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {setup.scales.map((s) => (
          <Panel key={s._id} flush title={<>{s.name}{s.isDefault && <StatusBadge status="default" tone="brand" className="ml-2">Used for new exams</StatusBadge>}</>} action={<span className="flex">{can(me, "academics", "update") && <ScaleForm scale={s} type={type} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}{can(me, "academics", "delete") && !s.isDefault && <DeleteAcademic kind="scales" id={s._id} name={s.name} />}</span>}>
            <p className="px-4 pb-2 text-sm text-muted-foreground lg:px-5">Pass at {s.passPercent}%</p>
            <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
              {s.bands.map((b) => <li key={b.grade} className="flex items-center gap-4 px-4 py-2 text-sm lg:px-5"><span className="w-10 font-display font-semibold">{b.grade}</span><span className="tabular-nums">{b.minPercent}% and above</span><span className="ml-auto text-muted-foreground">{[b.label, type === "college" && `${b.point} points`].filter(Boolean).join(", ")}</span></li>)}
            </ul>
          </Panel>
        ))}
      </div>
      {!setup.scales.length && <div className="rounded-xl border bg-card"><EmptyState title="No grading scale yet" text="An exam needs one to turn percentages into grades." /></div>}
    </>
  );
}
