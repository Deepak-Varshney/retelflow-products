import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Panel } from "@/components/kit";

const LINKS = [
  { href: "/setup/institution", title: "Institution", text: "Attendance rules, bell times, late fee, UPI, library and the enquiry form" },
  { href: "/setup/academics", title: "Academics", text: "Years, classes, sections, subjects, teachers and grading" },
];

/** School rules live in their own setup pages, so this only points there. */
export function ProductSettings({}: { settings: Record<string, unknown>; editable: boolean }) {
  return (
    <Panel title="School rules" flush>
      <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
        {LINKS.map((l) => (
          <li key={l.href}><Link href={l.href} className="flex min-h-14 items-center justify-between gap-4 px-4 py-2.5 hover:bg-muted lg:px-5"><span className="min-w-0"><span className="block text-sm font-medium">{l.title}</span><span className="block text-sm text-muted-foreground">{l.text}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" /></Link></li>
        ))}
      </ul>
    </Panel>
  );
}
