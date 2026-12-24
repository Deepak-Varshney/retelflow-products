import type { Metadata } from "next";
import { KeyRound, LogOut } from "lucide-react";
import { changePassword } from "@/actions/session";
import { Avatar, Detail, FormDialog, FormField, PageHeader, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMe } from "@/lib/session";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const me = await getMe();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Your account" />
      {me.mustChangePassword && <p className="mb-4 rounded-xl bg-warning/14 px-4 py-3 text-sm text-warning">You are using a password someone set for you. Please change it.</p>}
      <Panel>
        <div className="flex items-center gap-4">
          <Avatar name={me.name} src={me.photoUrl} className="size-14 text-base" />
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-semibold">{me.name}</p>
            <p className="text-sm text-muted-foreground">{me.roleName}, {me.org.name}</p>
          </div>
        </div>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <Detail label="Email">{me.email}</Detail>
          <Detail label="Phone">{me.phone}</Detail>
        </dl>
        <div className="mt-6 flex flex-wrap gap-2">
          <FormDialog trigger={<Button variant="outline"><KeyRound />Change password</Button>} title="Change password" description="Other devices will be signed out." action={changePassword} submitLabel="Change password" successMessage="Password changed">
            <FormField label="Current password" name="current"><Input id="current" name="current" type="password" autoComplete="current-password" required className="h-9" /></FormField>
            <FormField label="New password" name="next" hint="At least 8 characters"><Input id="next" name="next" type="password" minLength={8} maxLength={72} autoComplete="new-password" required className="h-9" /></FormField>
            <FormField label="Repeat new password" name="confirm"><Input id="confirm" name="confirm" type="password" minLength={8} maxLength={72} autoComplete="new-password" required className="h-9" /></FormField>
          </FormDialog>
          {/* A plain link: the route handler clears the cookies. */}
          <Button variant="ghost" nativeButton={false} render={<a href="/logout" />}><LogOut />Sign out</Button>
        </div>
      </Panel>
    </div>
  );
}
