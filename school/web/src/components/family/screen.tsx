import { PageHeader } from "@/components/kit/layout";
import { Problem } from "@/components/mobile/problem";
import type { StudentRef } from "@/lib/types";
import { getChild } from "./child";
import { ChildTabs } from "./child-tabs";

/** The frame of every family screen. For a parent it names the child and offers the others; a student has only themself. */
export async function FamilyScreen({ title, wanted, parentPath, action, children }: { title: string; wanted?: string; parentPath?: string; action?: (student: StudentRef) => React.ReactNode; children: (student: StudentRef) => React.ReactNode | Promise<React.ReactNode> }) {
  const child = await getChild(wanted);
  if (!child.ok)
    return (
      <>
        <PageHeader title={title} />
        <Problem title={`${title} did not load`} message={child.message} />
      </>
    );
  const { student, siblings } = child;
  return (
    <>
      {parentPath && <ChildTabs students={siblings} selected={student._id} path={parentPath} />}
      <PageHeader title={title} description={parentPath && siblings.length < 2 ? `${student.name}${student.section ? `, ${student.section.label}` : ""}` : undefined}>{action?.(student)}</PageHeader>
      <div key={student._id} className="page-in">{await children(student)}</div>
    </>
  );
}
