"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteRole, saveRolePermissions } from "@/actions/admin";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Action, Permissions, Resource, Role } from "@/lib/base-types";

const COLUMNS: { action: Action; label: string }[] = [
  { action: "read", label: "View" },
  { action: "create", label: "Add" },
  { action: "update", label: "Edit" },
  { action: "delete", label: "Delete" },
];

export function RoleMatrix({ role, resources, own, editable, deletable }: { role: Role; resources: Resource[]; own: Permissions; editable: boolean; deletable: boolean }) {
  const [permissions, setPermissions] = useState(role.permissions);
  const [pending, start] = useTransition();
  const changed = JSON.stringify(permissions) !== JSON.stringify(role.permissions);

  // Any other access needs View, and removing View removes the rest.
  const toggle = (resource: string, action: Action, on: boolean) =>
    setPermissions((current) => {
      const before = current[resource] ?? [];
      const wanted = on ? new Set<Action>([...before, "read", action]) : new Set(action === "read" ? [] : before.filter((a) => a !== action));
      const next = COLUMNS.map((c) => c.action).filter((a) => wanted.has(a));
      const { [resource]: _removed, ...rest } = current;
      return next.length ? { ...rest, [resource]: next } : rest;
    });

  const save = () =>
    start(async () => {
      const result = await saveRolePermissions(role._id, permissions);
      if (result.success) toast.success("Role saved");
      else toast.error(result.message);
    });

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 lg:px-5">
        <div>
          <p className="font-medium">{role.name}</p>
          <p className="text-sm text-muted-foreground">{role.description || "No description"}. Used by {role.users}.</p>
        </div>
        <div className="flex gap-2">
          {deletable && <ConfirmButton label="Delete" variant="destructive" title={`Delete ${role.name}?`} text="This cannot be undone." action={() => deleteRole(role._id)} />}
          {editable && <Button onClick={save} disabled={!changed || pending}>{pending ? "Saving" : "Save changes"}</Button>}
        </div>
      </div>
      {[...new Set(resources.map((r) => r.group))].map((group) => (
        <fieldset key={group} className="border-b last:border-b-0">
          <legend className="sr-only">{group}</legend>
          <div className="grid grid-cols-[1fr_repeat(4,2.75rem)] items-center gap-x-1 bg-muted/50 px-4 py-2 text-xs text-muted-foreground sm:grid-cols-[1fr_repeat(4,5rem)] lg:px-5">
            <span>{group}</span>
            {COLUMNS.map((c) => <span key={c.action} className="text-center">{c.label}</span>)}
          </div>
          {resources.filter((r) => r.group === group).map((resource) => (
            <div key={resource.key} className="grid min-h-11 grid-cols-[1fr_repeat(4,2.75rem)] items-center gap-x-1 px-4 text-sm sm:grid-cols-[1fr_repeat(4,5rem)] lg:px-5">
              <span className="py-2">{resource.label}</span>
              {COLUMNS.map(({ action, label }) => {
                const checked = permissions[resource.key]?.includes(action) ?? false;
                return (
                  <label key={action} className="grid min-h-11 cursor-pointer place-items-center">
                    <Checkbox checked={checked} disabled={!editable || !own[resource.key]?.includes(action)} onCheckedChange={(on) => toggle(resource.key, action, on)} aria-label={`${label} ${resource.label}`} />
                  </label>
                );
              })}
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
