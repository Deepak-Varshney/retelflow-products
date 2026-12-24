import type { Metadata } from "next";
import { apiData } from "@/api/base";
import { Templates } from "@/components/clinical/templates";
import { requireAccess } from "@/lib/session";
import type { RxTemplate } from "@/lib/types";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  await requireAccess("consultations", "create");
  return <Templates templates={await apiData<RxTemplate[]>("/rx-templates", [])} />;
}
