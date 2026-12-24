import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function Back({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="press -mt-3 -ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-lg pr-3 pl-1 text-sm font-medium text-muted-foreground lg:min-h-9"><ChevronLeft className="size-4" />{children}</Link>;
}
