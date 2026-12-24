import type { Metadata } from "next";
import { NoticesScreen } from "@/components/family/screens";
import { PageHeader } from "@/components/kit/layout";
import type { Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Notices" };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const { open, page } = await searchParams;
  await requireAccess("notices");
  return (
    <>
      <PageHeader title="Notices" />
      <NoticesScreen open={open} page={page} />
    </>
  );
}
