import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { createRole } from "@/actions/admin";
import { apiData } from "@/api/base";
import { FormDialog, FormField, PageHeader, Segmented } from "@/components/kit";
import { RoleMatrix } from "@/components/shell/role-matrix";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Params, Resource, Role } from "@/lib/base-types";
import { can, OWNER_KEY } from "@/lib/can";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Roles" };

export default async function RolesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("roles");
  const [{ role: selected }, { roles, resources }] = await Promise.all([searchParams, apiData<{ roles: Role[]; resources: Resource[] }>("/roles", { roles: [], resources: [] })]);
  const role = roles.find((r) => r.key === selected) ?? roles[0];
  return (
    <>
      <PageHeader title="Roles" description="Choose what each role can see and change. A change applies the next time they open a page.">
        {can(me, "roles", "create") && (
          <FormDialog trigger={<Button><Plus />Add role</Button>} title="Add a role" description="It starts with no access. Choose what it can do after adding it." action={createRole} submitLabel="Add role">
            <FormField label="Role name" name="name"><Input id="name" name="name" maxLength={60} required className="h-9" /></FormField>
            <FormField label="Description" name="description"><Input id="description" name="description" maxLength={200} className="h-9" /></FormField>
          </FormDialog>
        )}
      </PageHeader>
      <Segmented name="role" options={roles.map((r) => ({ value: r.key, label: r.name }))} className="mb-4" />
      {role && <RoleMatrix key={role._id} role={role} resources={resources} own={me.permissions} editable={can(me, "roles", "update") && role.key !== OWNER_KEY && role._id !== me.role} deletable={can(me, "roles", "delete") && !role.isSystem} />}
    </>
  );
}
