import type { Metadata } from "next";
import { BrandMark } from "@/components/brand";
import { LoginForm } from "@/components/shell/login-form";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Sign in" };

const RULED = "bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2.4375rem,var(--rule)_2.4375rem,var(--rule)_2.5rem)]";

/** A closed exercise book on the left, its first ruled page on the right. On a phone the cover sits on top. */
export default function LoginPage() {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-card lg:grid-cols-[minmax(24rem,2fr)_3fr] lg:grid-rows-1">
      <section className="relative overflow-hidden bg-jacket text-jacket-foreground">
        {/* The taped spine */}
        <span aria-hidden className="absolute inset-y-0 left-0 w-5 bg-black/20 shadow-[1px_0_0_rgb(255_255_255/0.12)] lg:w-9" />
        <div className="flex h-full items-center justify-center py-9 pr-6 pl-11 sm:py-12 lg:pr-12 lg:pl-20">
          <div className="w-full max-w-sm rounded-md bg-card p-1.5 text-card-foreground shadow-[0_18px_40px_-20px_rgb(0_0_0/0.6)]">
            <div className="rounded-[3px] border-2 border-primary px-5 py-5 lg:px-7 lg:py-8">
              <div className="flex items-center gap-3">
                <BrandMark className="size-11 lg:size-14" />
                <p className="font-display text-[1.65rem] leading-none font-bold lg:text-4xl">{BRAND.name}</p>
              </div>
              <p className="mt-4 border-b border-rule pb-1.5 text-sm lg:mt-8 lg:text-base">{BRAND.description}.</p>
              <p className="mt-2 hidden border-b border-rule pb-1.5 text-muted-foreground lg:block">Attendance, homework, marks and fees.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="relative">
        <div aria-hidden className={`absolute inset-0 opacity-70 ${RULED}`} />
        <span aria-hidden className="absolute inset-y-0 left-5 w-px bg-margin lg:left-24" />
        <div className="relative mx-auto flex h-full w-full max-w-md flex-col justify-start py-9 pr-6 pl-11 sm:pl-12 lg:justify-center lg:px-8">
          <h1 className="mb-6 text-[1.75rem] leading-tight font-bold">Sign in</h1>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
