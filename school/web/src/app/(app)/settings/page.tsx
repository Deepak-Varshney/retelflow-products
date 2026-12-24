import type { Metadata } from "next";
import { saveOrg } from "@/actions/admin";
import { FormDialog, FormField, Detail, PageHeader, Panel } from "@/components/kit";
import { ProductSettings } from "@/components/settings/product-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

const FIELDS = [
  { name: "name", label: "Name" },
  { name: "phone", label: "Phone" },
  { name: "email", label: "Email" },
  { name: "address", label: "Address" },
  { name: "city", label: "City" },
  { name: "state", label: "State" },
  { name: "pincode", label: "PIN code" },
  { name: "gstin", label: "GSTIN" },
  { name: "logoUrl", label: "Logo link (https)" },
] as const;

export default async function SettingsPage() {
  const me = await requireAccess("settings");
  const editable = can(me, "settings", "update");
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4">
        <Panel
          title="Organisation"
          action={editable && (
            <FormDialog trigger={<Button variant="outline" size="sm">Edit</Button>} title="Organisation" description="Printed on every document." action={saveOrg}>
              <div className="grid gap-4 sm:grid-cols-2">
                {FIELDS.map((f) => <FormField key={f.name} label={f.label} name={f.name}><Input id={f.name} name={f.name} defaultValue={me.org[f.name]} required={f.name === "name"} className="h-9" /></FormField>)}
              </div>
            </FormDialog>
          )}
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{FIELDS.map((f) => <Detail key={f.name} label={f.label}>{me.org[f.name]}</Detail>)}</dl>
        </Panel>
        <ProductSettings settings={me.org.settings} editable={editable} />
      </div>
    </>
  );
}
