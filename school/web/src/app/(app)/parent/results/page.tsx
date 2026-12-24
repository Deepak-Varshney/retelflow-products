import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family/screen";
import { ResultsScreen } from "@/components/family/screens";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Results" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  await requireAccess("exams");
  return (
    <FamilyScreen title="Results" wanted={query.student} parentPath="/parent/results">
      {(student) => <ResultsScreen student={student} path="/parent/results" card={query.card} />}
    </FamilyScreen>
  );
}
