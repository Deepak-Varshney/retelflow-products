"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { signIn } from "@/actions/session";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, undefined);
  const [identifier, setIdentifier] = useState("");
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} className="grid gap-4">
      <FormField label="Email or phone" name="identifier">
        <Input id="identifier" name="identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" autoCapitalize="none" required className="h-11 bg-card" />
      </FormField>
      <FormField label="Password" name="password">
        <div className="relative">
          <Input id="password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required className="h-11 bg-card pr-12" />
          <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-muted-foreground">
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </FormField>
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="mt-1 h-11 w-full text-[0.95rem]">{pending ? "Signing in" : "Sign in"}</Button>
      <p className="text-center text-xs text-muted-foreground">Forgot your password? Ask your administrator to reset it.</p>
    </form>
  );
}
