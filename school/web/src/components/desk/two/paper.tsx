import { apiData } from "@/api/base";
import type { Me } from "@/lib/base-types";
import type { Institution } from "@/lib/types";
import { PrintBar } from "./print-bar";

export const loadInstitution = () => apiData<Institution | null>("/institution", null);

// Paper is white in both themes, so the tokens go back to their light values inside a sheet.
const PAPER = {
  "--background": "#ffffff",
  "--card": "#ffffff",
  "--card-foreground": "#14213d",
  "--foreground": "#14213d",
  "--muted": "#f1f5fb",
  "--muted-foreground": "#53607c",
  "--border": "#c5d0e2",
  "--rule": "#c9d8ee",
  "--primary": "#2152c4",
  colorScheme: "light",
} as React.CSSProperties;

export function PaperPage({ children, label, pages }: { children: React.ReactNode; label?: string; pages?: number }) {
  return (
    <>
      <PrintBar label={label} note={pages && pages > 1 ? `${pages} pages` : undefined} />
      <div style={PAPER} className="text-foreground">{children}</div>
    </>
  );
}

/** One A4 page: 273mm is what the 12mm print margins leave, with a little room so no blank page follows. */
export function Sheet({ children }: { children: React.ReactNode }) {
  return <article className="print-sheet mb-6 flex flex-col border bg-card p-5 text-[0.8rem] leading-snug shadow-sm sm:p-10 print:mb-0 print:min-h-[270mm] print:not-last:break-after-page">{children}</article>;
}

/** The school's name block for report cards and certificates. */
export function SchoolHead({ me, institution, title, sub }: { me: Me; institution: Institution | null; title: string; sub?: string }) {
  const name = institution?.name || me.org.name;
  const place = institution?.address || [me.org.address, me.org.city, me.org.state, me.org.pincode].filter(Boolean).join(", ");
  const ids = [institution?.board, institution?.affiliationNo && `Affiliation no. ${institution.affiliationNo}`, institution?.udiseCode && `UDISE ${institution.udiseCode}`].filter(Boolean).join("   |   ");
  const contact = [institution?.phone || me.org.phone, institution?.email || me.org.email].filter(Boolean).join("   |   ");
  return (
    <header>
      <div className="flex items-center justify-center gap-5 border-b-4 border-double border-foreground pb-4 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {me.org.logoUrl && <img src={me.org.logoUrl} alt="" className="h-16 w-auto shrink-0" />}
        <div className="min-w-0">
          <p className="font-display text-2xl leading-tight font-bold sm:text-3xl">{name}</p>
          {ids && <p className="mt-1 text-xs">{ids}</p>}
          {place && <p className="mt-0.5 text-xs text-muted-foreground">{place}</p>}
          {contact && <p className="text-xs text-muted-foreground">{contact}</p>}
        </div>
      </div>
      <div className="py-4 text-center">
        <h1 className="font-display text-xl font-semibold">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}
      </div>
    </header>
  );
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex gap-2"><dt className="w-28 shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 font-medium break-words">{children || "-"}</dd></div>;
}

export function Signatures({ names }: { names: { label: string; name?: string }[] }) {
  return (
    <div className="mt-auto flex items-end justify-between gap-6 pt-16">
      {names.map((n) => <div key={n.label} className="min-w-0 flex-1 border-t border-foreground pt-1.5 text-center text-xs"><p className="min-h-4 font-medium">{n.name}</p><p className="text-muted-foreground">{n.label}</p></div>)}
    </div>
  );
}
