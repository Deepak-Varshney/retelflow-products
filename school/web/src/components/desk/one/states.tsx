import { Lock } from "lucide-react";
import { EmptyState } from "@/components/kit";
import { LinkButton } from "./fields";

/** Used on role homes, where sending the visitor "home" would loop. */
export function NoAccess() {
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon={Lock} title="Your role does not include this page" text="Ask an administrator to change your role if you need it.">
        <LinkButton href="/account" variant="outline">Open my account</LinkButton>
      </EmptyState>
    </div>
  );
}
