import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family/screen";
import { HomeworkScreen } from "@/components/family/screens";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Homework" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  await requireAccess("homework");
  return (
    <FamilyScreen title="Homework" wanted={query.student} parentPath="/parent/homework">
      {(student) => <HomeworkScreen student={student} due={query.due} page={query.page} />}
    </FamilyScreen>
  );
}
