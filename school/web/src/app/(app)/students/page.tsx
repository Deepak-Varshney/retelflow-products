import type { Metadata } from "next";
import { GraduationCap, UserPlus } from "lucide-react";
import { getInstitution, getSetup, load } from "@/components/desk/one/data";
import { CallButton, choices, fromRefs, LinkButton } from "@/components/desk/one/fields";
import { Avatar, DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge, type Column } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { STUDENT_STATUSES, TERMS, type StudentRow } from "@/lib/types";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("students");
  const { q, section, level, status, page } = await searchParams;
  const [list, setup, institution] = await Promise.all([load<Paged<StudentRow>>("/students", { q, section, level, status, page, limit: 50 }), getSetup(), getInstitution()]);
  const terms = TERMS[institution.type];
  const sections = setup.sections.filter((s) => s.status === "active" && (!level || s.level._id === level));
  const fees = can(me, "fees");
  const columns: Column<StudentRow>[] = [
    { key: "name", label: "Student", render: (s) => <span className="flex items-center gap-3"><Avatar name={s.name} className="size-8" /><span>{s.name}<span className="block text-xs font-normal text-muted-foreground tabular-nums">{s.admissionNo}</span></span></span> },
    { key: "section", label: terms.section, render: (s) => s.section?.label ?? "-" },
    { key: "roll", label: terms.rollNo, align: "right", render: (s) => s.rollNo ?? "-" },
    { key: "guardian", label: "Parent", render: (s) => (s.primaryGuardian ? <span className="block">{s.primaryGuardian.name}<span className="block text-xs text-muted-foreground tabular-nums">{s.primaryGuardian.phone}</span></span> : "-") },
    ...(fees ? [{ key: "due", label: "Fees due", align: "right" as const, render: (s: StudentRow) => (s.duePaise ? <span className="font-medium text-destructive">{money(s.duePaise)}</span> : <span className="text-muted-foreground">Clear</span>) }] : []),
    ...(status && status !== "active" ? [{ key: "status", label: "Status", render: (s: StudentRow) => <StatusBadge status={s.status} /> }] : []),
    { key: "call", label: "", align: "right", render: (s) => s.primaryGuardian && <CallButton phone={s.primaryGuardian.phone} name={s.primaryGuardian.name} /> },
  ];

  return (
    <>
      <PageHeader title="Students" description={`${list.total.toLocaleString("en-IN")} ${list.total === 1 ? "student" : "students"}${q || section || level ? " match" : ""}`}>
        {can(me, "students", "create") && <LinkButton href="/students/new" size="lg"><UserPlus />Admit a student</LinkButton>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Search name, admission no. or phone" className="sm:w-72" />
        <FilterSelect name="level" label={`All ${terms.levels.toLowerCase()}`} options={setup.levels.map((l) => ({ value: l._id, label: institution.type === "college" ? `${l.programme.name}, ${l.name}` : l.name }))} />
        <FilterSelect name="section" label="All sections" options={fromRefs(sections)} />
        <FilterSelect name="status" label="Studying now" options={choices(STUDENT_STATUSES.filter((s) => s !== "active"))} />
      </div>
      <DataList
        rows={list.items}
        href={(s) => `/students/${s._id}`}
        columns={columns}
        empty={<EmptyState icon={GraduationCap} title="No students found" text={q || section || level || status ? "Check the spelling or clear a filter." : "Admit the first student to start the register."} />}
        card={(s) => (
          <div className="flex items-center gap-3">
            <Avatar name={s.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{s.name}</p>
              <p className="truncate text-sm text-muted-foreground">{s.section ? `${s.section.label}${s.rollNo ? `, roll ${s.rollNo}` : ""}` : s.admissionNo}</p>
            </div>
            {fees && Boolean(s.duePaise) && <span className="shrink-0 text-sm font-medium text-destructive tabular-nums">{money(s.duePaise)}</span>}
            {s.status !== "active" && <StatusBadge status={s.status} />}
          </div>
        )}
      />
      <Pager {...list} />
    </>
  );
}
