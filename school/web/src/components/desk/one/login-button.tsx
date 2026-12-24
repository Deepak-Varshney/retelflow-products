"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { createLogin } from "@/actions/desk-students";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { LoginCreated } from "@/lib/types";
import { SelectField, type Choice } from "./fields";

/** Makes a login or resets its password. The password is shown this once. */
export function LoginButton({ kind, id, name, hasLogin, page, roles }: { kind: "students" | "guardians" | "staff"; id: string; name: string; hasLogin: boolean; page: string; roles?: Choice[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<LoginCreated | null>(null);
  const [role, setRole] = useState(roles?.[0]?.value ?? "");
  const [pending, start] = useTransition();

  const run = () => start(async () => {
    setError("");
    const result = await createLogin(kind, id, page, hasLogin ? { reset: true } : { roleKey: role || undefined });
    if (!result.success || !result.data) return setError(result.message ?? "Could not make the login. Try again.");
    setMade(result.data);
  });
  const copy = async () => {
    if (!made) return;
    try {
      await navigator.clipboard.writeText(`Login: ${made.login}\nPassword: ${made.temporaryPassword}`);
      toast.success("Copied");
    } catch {
      toast.error("Copying is blocked here. Write the details down.");
    }
  };

  return (
    <ResponsiveDialog
      trigger={<Button variant="outline"><KeyRound />{hasLogin && !made ? "Reset password" : hasLogin ? "Login details" : "Make login"}</Button>}
      title={made ? "Login is ready" : hasLogin ? `Reset the password for ${name}?` : `Make a login for ${name}`}
      description={made ? "Give these to them now. The password is not shown again." : hasLogin ? "The old password stops working at once." : "They choose their own password after the first sign-in."}
      open={open}
      onOpenChange={(next) => { setOpen(next); setError(""); if (!next) setMade(null); }}
    >
      <div className="grid gap-4 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        {made ? (
          <>
            <dl className="grid gap-3 rounded-lg border border-(color:--rule) p-4">
              <div><dt className="text-xs text-muted-foreground">Login</dt><dd className="text-base font-medium break-all select-all">{made.login}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Password</dt><dd className="font-mono text-lg font-medium select-all">{made.temporaryPassword}</dd></div>
            </dl>
            <Button size="lg" onClick={copy}><Copy />Copy both</Button>
          </>
        ) : (
          <>
            {!hasLogin && roles && <SelectField label="Role" name="roleKey" options={roles} value={role} onChange={(e) => setRole(e.target.value)} />}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button size="lg" onClick={run} disabled={pending} className="sm:ml-auto">{pending ? "Working" : hasLogin ? "Reset password" : "Make login"}</Button>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
