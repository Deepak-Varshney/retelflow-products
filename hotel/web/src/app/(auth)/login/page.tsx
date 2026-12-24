import type { Metadata } from "next";
import { BrandMark } from "@/components/brand";
import { LoginScene } from "@/components/mobile/login-scene";
import { LoginForm } from "@/components/shell/login-form";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[1.15fr_1fr]">
      <LoginScene className="h-[34dvh] min-h-44 shrink-0 lg:h-auto" />
      <div className="relative -mt-6 flex-1 rounded-t-3xl bg-background px-5 pt-7 pb-10 lg:mt-0 lg:grid lg:place-items-center lg:rounded-none lg:p-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="flex items-center gap-3"><BrandMark className="size-11" /><span className="font-display text-lg font-semibold">{BRAND.name}</span></div>
          <h1 className="mt-6 text-3xl leading-tight font-semibold">Good to see you</h1>
          <p className="mt-1.5 mb-6 text-sm text-muted-foreground">Sign in to open your hotel.</p>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
