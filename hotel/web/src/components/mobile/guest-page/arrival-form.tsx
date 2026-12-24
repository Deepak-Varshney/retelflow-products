"use client";

import { useState, useTransition } from "react";
import { CircleCheckBig } from "lucide-react";
import { toast } from "sonner";
import { saveArrivalDetails } from "@/actions/guest-page";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ArrivalForm({ token, done, eta }: { token: string; done: boolean; eta: string }) {
  const [editing, setEditing] = useState(!done);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  if (!editing)
    return (
      <div className="flex items-center gap-3">
        <CircleCheckBig className="size-6 shrink-0 text-success" />
        <p className="flex-1">Nothing more to do{eta && <>. We expect you at {eta}</>}.</p>
        <Button variant="outline" size="lg" onClick={() => setEditing(true)}>Change</Button>
      </div>
    );

  const input = (name: string, label: string, props: React.ComponentProps<"input">, className?: string) => <FormField label={label} name={name} className={className}><Input id={name} name={name} maxLength={200} className="h-12" {...props} /></FormField>;
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setError("");
        start(async () => {
          const result = await saveArrivalDetails(token, form).catch(() => ({ success: false, message: "No connection. Your answers are still here, so try again." }));
          if (!result.success) return setError(result.message ?? "Could not save. Try again.");
          setEditing(false);
          toast.success("Saved. See you soon.");
        });
      }}
    >
      <p className="text-sm text-muted-foreground">Only the hotel sees this. {done && "Leave a field empty to keep what you sent before."}</p>
      <div className="grid grid-cols-2 gap-3">
        {input("eta", "Arriving at", { type: "time", defaultValue: /^\d{2}:\d{2}$/.test(eta) ? eta : "" })}
        {input("nationality", "Nationality", { placeholder: "Indian" })}
        {input("phone", "Phone", { type: "tel", autoComplete: "tel" }, "col-span-2 sm:col-span-1")}
        {input("email", "Email", { type: "email", autoComplete: "email" }, "col-span-2 sm:col-span-1")}
        {input("address", "Home address", { autoComplete: "street-address" }, "col-span-2")}
        {input("city", "City", { autoComplete: "address-level2" }, "col-span-2")}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="h-[3.25rem] rounded-xl text-base">{pending ? "Saving" : "Send to the hotel"}</Button>
    </form>
  );
}
