import type { Metadata } from "next";
import { cache } from "react";
import { api } from "@/api/base";
import { EnquireForm } from "@/components/desk/one/enquire-form";
import type { PublicEnquiryForm } from "@/lib/types";

const getForm = cache((slug: string) => api<PublicEnquiryForm>(`/public/enquiry/${encodeURIComponent(slug)}`));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const form = await getForm((await params).slug);
  return { title: form.success ? { absolute: `Admission enquiry, ${form.data.institution.name}` } : "Admission enquiry" };
}

export default async function EnquirePage({ params }: Props) {
  const { slug } = await params;
  const form = await getForm(slug);
  return (
    <main className="min-h-dvh sm:py-10">
      <div className="relative mx-auto min-h-dvh w-full max-w-lg bg-card pr-5 pl-12 before:absolute before:inset-y-0 before:left-8 before:w-px before:bg-(--margin) sm:min-h-0 sm:overflow-hidden sm:rounded-xl sm:border sm:pr-8 sm:pl-16 sm:before:left-11">
        {form.success ? (
          <div className="pt-[calc(2rem+env(safe-area-inset-top))] pb-10">
            <p className="text-sm text-muted-foreground">Admission enquiry</p>
            <h1 className="mt-1 text-2xl leading-tight font-semibold">{form.data.institution.name}</h1>
            {form.data.institution.address && <p className="mt-1.5 text-sm text-muted-foreground">{form.data.institution.address}</p>}
            <div className="mt-7"><EnquireForm slug={slug} form={form.data} /></div>
          </div>
        ) : (
          <div className="py-16">
            <h1 className="text-xl font-semibold">{/not open/i.test(form.message) ? "This enquiry form is not open" : "The form could not load"}</h1>
            <p className="mt-2 text-muted-foreground">{/not open/i.test(form.message) ? "Please call the office, or ask them for a new link." : "Please try again in a few minutes."}</p>
          </div>
        )}
      </div>
    </main>
  );
}
