import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family/screen";
import { AttendanceScreen } from "@/components/family/screens";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Attendance" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  await requireAccess("attendance");
  return (
    <FamilyScreen title="Attendance" wanted={query.student}>
      {(student) => <AttendanceScreen student={student} />}
    </FamilyScreen>
  );
}
