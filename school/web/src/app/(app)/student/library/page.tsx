import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family/screen";
import { BooksList } from "@/components/family/screens";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Library" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  await requireAccess("library");
  return (
    <FamilyScreen title="Library" wanted={query.student}>
      {(student) => <BooksList student={student} />}
    </FamilyScreen>
  );
}
