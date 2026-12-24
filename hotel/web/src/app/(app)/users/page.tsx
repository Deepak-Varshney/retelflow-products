import type { Metadata } from "next";
import { Plus, Users } from "lucide-react";
import { saveUser } from "@/actions/admin";
import { apiData } from "@/api/base";
import { Avatar, DataList, EmptyState, FilterSelect, FormDialog, FormField, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Paged, Params, Role, User } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Staff and logins" };

function UserForm({ user, roles, trigger }: { user?: User; roles: Role[]; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={user ? user.name : "Add a login"} description={user ? "Leave the password empty to keep the current one." : "They will be asked to choose their own password."} action={saveUser.bind(null, user?._id ?? null)} submitLabel={user ? "Save" : "Add login"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={user?.name} required className="h-9" /></FormField>
        <FormField label="Designation" name="title"><Input id="title" name="title" defaultValue={user?.title} className="h-9" /></FormField>
        <FormField label="Phone" name="phone"><Input id="phone" name="phone" type="tel" defaultValue={user?.phone} className="h-9" /></FormField>
        <FormField label="Email" name="email"><Input id="email" name="email" type="email" defaultValue={user?.email} className="h-9" /></FormField>
        <FormField label="Role" name="role">
          <NativeSelect id="role" name="role" defaultValue={user?.role?._id ?? ""} required className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Choose a role</NativeSelectOption>
            {roles.map((r) => <NativeSelectOption key={r._id} value={r._id}>{r.name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        {user && (
          <FormField label="Status" name="status">
            <NativeSelect id="status" name="status" defaultValue={user.status} className="w-full [&>select]:h-9">
              <NativeSelectOption value="active">Active</NativeSelectOption>
              <NativeSelectOption value="inactive">Inactive</NativeSelectOption>
            </NativeSelect>
          </FormField>
        )}
        <FormField label={user ? "New password" : "First password"} name="password" hint="At least 8 characters"><Input id="password" name="password" type="password" minLength={8} maxLength={72} autoComplete="new-password" required={!user} className="h-9" /></FormField>
      </div>
    </FormDialog>
  );
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("users");
  const params = await searchParams;
  const [users, { roles }] = await Promise.all([
    apiData<Paged<User>>("/users", { items: [], total: 0, page: 1, limit: 25 }, params),
    can(me, "roles") ? apiData<{ roles: Role[] }>("/roles", { roles: [] }) : { roles: [] as Role[] },
  ]);
  const editable = can(me, "users", "update") && roles.length > 0;
  const edit = (user: User) => editable && user._id !== me._id && <UserForm user={user} roles={roles} trigger={<Button variant="ghost" size="sm">Edit</Button>} />;

  return (
    <>
      <PageHeader title="Staff and logins" description="Everyone who can sign in, and the role that decides what they see.">
        {can(me, "users", "create") && roles.length > 0 && <UserForm roles={roles} trigger={<Button><Plus />Add login</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Search name, email or phone" />
        {roles.length > 0 && <FilterSelect name="role" label="All roles" options={roles.map((r) => ({ value: r._id, label: r.name }))} />}
        <FilterSelect name="status" label="Any status" options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
      </div>
      <DataList
        rows={users.items}
        empty={<EmptyState icon={Users} title="No logins found" text="Change the search or add a new login." />}
        columns={[
          { key: "name", label: "Name", render: (u) => <span className="flex items-center gap-3"><Avatar name={u.name} className="size-8" /><span><span className="block font-medium">{u.name}</span><span className="text-xs text-muted-foreground">{u.title}</span></span></span> },
          { key: "contact", label: "Contact", render: (u) => <><span className="block">{u.phone}</span><span className="text-muted-foreground">{u.email}</span></> },
          { key: "role", label: "Role", render: (u) => u.role?.name ?? "-" },
          { key: "status", label: "Status", render: (u) => <StatusBadge status={u.status} /> },
          { key: "last", label: "Last sign-in", render: (u) => dateTime(u.lastLoginAt) },
          { key: "edit", label: "", align: "right", render: edit },
        ]}
        card={(u) => (
          <div className="flex items-center gap-3">
            <Avatar name={u.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{u.name}</p>
              <p className="truncate text-xs text-muted-foreground">{u.role?.name}, {u.phone ?? u.email}</p>
            </div>
            {u.status === "inactive" && <StatusBadge status={u.status} />}
            {edit(u)}
          </div>
        )}
      />
      <Pager {...users} />
    </>
  );
}
