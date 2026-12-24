"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { findStudents } from "@/actions/desk-lookup";
import { Picker, type PickerOption } from "@/components/kit";

/** Pick a student and their fee account opens. `focus` puts the cursor in the search box on arrival. */
export function StudentJump({ chosen, focus }: { chosen?: PickerOption; focus?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    if (focus) document.getElementById("collect-student")?.focus();
  }, [focus]);
  return (
    <div aria-busy={pending}>
      <Picker
        name="collect-student"
        search={findStudents}
        placeholder="Name, admission number or phone"
        defaultOption={chosen}
        onPick={(o) => start(() => router.push(o ? `/fees/collect?student=${o.value}` : "/fees/collect"))}
      />
      {pending && <p role="status" className="mt-2 text-sm text-muted-foreground">Opening the account</p>}
    </div>
  );
}
