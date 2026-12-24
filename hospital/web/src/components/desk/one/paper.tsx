import Link from "next/link";
import { PrintButton } from "@/components/kit";
import type { Org } from "@/lib/base-types";
import type { HospitalSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Paper is always black on white, also when the app is in dark mode. */
const INK = { "--foreground": "#000", "--muted-foreground": "#333", "--border": "#999", "--card": "#fff", colorScheme: "light" } as React.CSSProperties;
const PAGE = { a4: "@page { size: A4; margin: 12mm; }", roll: "@page { size: 80mm 200mm; margin: 3mm; }", token: "@page { size: 80mm 120mm; margin: 3mm; }" };

export function Paper({ size, children, sizes }: { size: keyof typeof PAGE; children: React.ReactNode; sizes?: { label: string; href: string; active: boolean }[] }) {
  return (
    <>
      <style>{PAGE[size]}</style>
      <div className="no-print mb-4 flex flex-wrap items-center justify-center gap-2">
        {sizes?.map((s) => <Link key={s.label} href={s.href} replace aria-current={s.active ? "page" : undefined} className={cn("press flex h-11 items-center rounded-lg border px-3.5 text-sm lg:h-9", s.active && "border-primary bg-brand-soft font-medium text-brand")}>{s.label}</Link>)}
        <PrintButton />
      </div>
      <div style={INK} className={cn("print-sheet mx-auto bg-white text-black", size === "a4" ? "max-w-[48rem] text-sm" : "w-full max-w-[74mm] text-[12px] leading-snug")}>{children}</div>
    </>
  );
}

/** The heading for narrow rolls. A4 uses the kit's Letterhead. */
export function RollHead({ org, settings }: { org: Org; settings?: Partial<HospitalSettings> }) {
  const place = [org.address, org.city, org.pincode].filter(Boolean).join(", ");
  return (
    <header className="mb-2 border-b border-dashed border-black pb-2 text-center">
      <p className="font-display text-base leading-tight font-semibold">{org.name}</p>
      {place && <p>{place}</p>}
      {org.phone && <p>{org.phone}</p>}
      {org.gstin && <p>GSTIN {org.gstin}</p>}
      {settings?.registrationNo && <p>Reg. no. {settings.registrationNo}</p>}
    </header>
  );
}

export const PrintNote = ({ text }: { text?: string }) => (text ? <p className="mt-3 text-center text-xs whitespace-pre-line">{text}</p> : null);
