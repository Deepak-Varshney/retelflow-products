import type { Metadata } from "next";
import { FeesScreen } from "@/components/family/fees-screen";
import { FamilyScreen } from "@/components/family/screen";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Fees" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  const me = await requireAccess("fees");
  return (
    <FamilyScreen title="Fees" wanted={query.student} parentPath="/parent/fees">
      {(student) => <FeesScreen student={student} mayClaim={can(me, "claims", "create")} school={me.org.name} />}
    </FamilyScreen>
  );
}
