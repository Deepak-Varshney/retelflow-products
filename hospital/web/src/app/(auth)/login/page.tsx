import type { Metadata } from "next";
import { LoginForm } from "@/components/shell/login-form";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Sign in" };

/** A wristband across the page: punched strap, printed name, and the form at its clasp. */
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col justify-center overflow-x-clip py-8">
      <div className="band-in mr-5 flex items-stretch rounded-r-[2.75rem] bg-strap text-on-strap sm:mr-10 lg:mr-0 lg:w-[calc(50%+30rem)] lg:rounded-r-[4rem]">
        <span aria-hidden className="strap-holes min-w-8 flex-1 lg:my-0" />
        <div className="w-full max-w-[18.5rem] py-6 pr-2 pl-1 sm:max-w-md sm:py-8 lg:max-w-[32rem] lg:py-12">
          <h1 className="text-[2.1rem] leading-[1.02] font-extrabold sm:text-5xl lg:text-6xl">{BRAND.name}</h1>
          <p className="mt-2.5 max-w-xs text-on-strap-muted lg:text-lg">One record for each patient, from the token to the discharge summary.</p>
        </div>
        <span aria-hidden className="hidden w-[23rem] shrink-0 items-center justify-end rounded-r-[4rem] bg-strap-deep pr-10 lg:flex"><span className="band-stud size-10 rounded-full border-[6px] border-on-strap-muted/70" /></span>
      </div>
      <div className="mx-auto mt-8 w-full max-w-sm px-5 lg:mr-[calc(50%-30rem)] lg:ml-auto lg:px-0">
        <h2 className="mb-5 text-xl font-bold">Sign in</h2>
        <LoginForm />
      </div>
    </main>
  );
}
