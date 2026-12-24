import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family/screen";
import { TimetableScreen } from "@/components/family/screens";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Timetable" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  await requireAccess("timetable");
  return (
    <FamilyScreen title="Timetable" wanted={query.student} parentPath="/parent/timetable">
      {(student) => <TimetableScreen student={student} />}
    </FamilyScreen>
  );
}
