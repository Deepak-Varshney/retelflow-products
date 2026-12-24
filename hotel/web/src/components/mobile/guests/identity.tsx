"use client";

import { useState, useTransition } from "react";
import { Eye, IdCard, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { eraseIdentity, readIdentity, saveIdentity } from "@/actions/guests";
import { ConfirmButton, Detail, FormDialog, FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { date } from "@/lib/format";
import { ID_TYPES, LABELS, type Guest, type GuestIdentity, type IdType } from "@/lib/types";
import { CopyButton } from "../bits";

/** The full number, fetched only when asked for. Each look is written to the activity log. */
export function useFullId(guest: string) {
  const [full, setFull] = useState<GuestIdentity | null>(null);
  const [pending, start] = useTransition();
  const show = () =>
    start(async () => {
      const result = await readIdentity(guest).catch(() => null);
      if (result?.success && result.data) setFull(result.data);
      else toast.error(result?.message ?? "No connection. Try again.");
    });
  return { full, pending, show, hide: () => setFull(null) };
}

function IdFields({ type: startType }: { type?: IdType }) {
  const [type, setType] = useState<IdType>(startType ?? "aadhaar");
  const aadhaar = type === "aadhaar";
  return (
    <>
      <FormField label="Kind of ID" name="type">
        <NativeSelect id="type" name="type" value={type} onChange={(e) => setType(e.target.value as IdType)} className="w-full [&>select]:h-9">
          {ID_TYPES.map((t) => <NativeSelectOption key={t} value={t}>{LABELS[t]}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
      <FormField key={aadhaar ? "short" : "full"} label={aadhaar ? "Last 4 digits" : "Number"} name="number" hint={aadhaar ? "We never keep the full Aadhaar number." : undefined}>
        <Input id="number" name="number" autoComplete="off" required inputMode={aadhaar ? "numeric" : undefined} pattern={aadhaar ? "\\d{4}" : undefined} maxLength={aadhaar ? 4 : 30} title={aadhaar ? "4 digits" : undefined} className="h-9" />
      </FormField>
      {type === "passport" && (
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Expires on" name="expiry"><Input id="expiry" name="expiry" type="date" className="h-9" /></FormField>
          <FormField label="Issued by" name="country"><Input id="country" name="country" maxLength={60} placeholder="Country" className="h-9" /></FormField>
        </div>
      )}
    </>
  );
}

export function IdentityPanel({ guest, canRead, canSave, canErase }: { guest: Guest; canRead: boolean; canSave: boolean; canErase: boolean }) {
  const { full, pending, show, hide } = useFullId(guest._id);
  const id = guest.identity;
  if (!canRead) return null;
  return (
    <Panel title="ID record" action={canSave && <FormDialog trigger={<Button variant="ghost" size="sm">{id ? "Replace" : "Add"}</Button>} title={id ? "Replace the ID" : "Add an ID"} action={saveIdentity.bind(null, guest._id)} successMessage="ID saved"><IdFields type={id?.type} /></FormDialog>}>
      {id ? (
        <>
          <div className="flex items-center gap-3">
            <IdCard className="size-6 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">{LABELS[id.type]}</p>
              <p className="font-semibold tracking-wide break-all tabular-nums">{full && id.type !== "aadhaar" ? full.number : `Ends in ${id.last4}`}</p>
            </div>
            {full && id.type !== "aadhaar" && <CopyButton value={full.number} label="Copy the ID number" />}
          </div>
          {full && (
            <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3">
              {full.expiry && <Detail label="Expires">{date(full.expiry)}</Detail>}
              {full.country && <Detail label="Issued by">{full.country}</Detail>}
              <Detail label="Checked by">{full.verifiedBy?.name}</Detail>
              <Detail label="Checked on">{date(full.verifiedAt)}</Detail>
            </dl>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {id.type !== "aadhaar" && <Button variant="outline" size="lg" disabled={pending} onClick={full ? hide : show}><Eye />{full ? "Hide" : pending ? "Opening" : "Show full number"}</Button>}
            {canErase && <ConfirmButton action={() => eraseIdentity(guest._id)} title="Erase this ID?" text="The number is removed for good. This cannot be undone." label={<><Trash2 />Erase</>} confirmLabel="Erase ID" variant="destructive" size="lg" successMessage="ID erased" />}
          </div>
          {id.type !== "aadhaar" && <p className="mt-2.5 text-xs text-muted-foreground">Looking at the full number is recorded in Activity.</p>}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No ID saved. It is asked for at check-in.</p>
      )}
    </Panel>
  );
}
