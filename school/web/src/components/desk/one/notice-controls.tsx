"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { readNotice, saveNotice } from "@/actions/desk-notices";
import { ActionButton, FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { NOTICE_AUDIENCES, type Notice, type NoticeAudience } from "@/lib/types";
import { CheckField, choices, SelectField, TextField, type Choice } from "./fields";
import { newKey } from "./client";

export function NoticeForm({ notice, sections, trigger }: { notice?: Notice; sections: Choice[]; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={notice ? "Edit notice" : "New notice"} description={notice ? "People are not told again about an edit." : "It reaches everyone chosen as soon as you send it."} action={saveNotice.bind(null, notice?._id ?? null)} submitLabel={notice ? "Save" : "Send notice"} successMessage={notice ? "Saved" : "Notice sent"}>
      <NoticeFields notice={notice} sections={sections} />
    </FormDialog>
  );
}

// Mounted only while the dialog is open, so one opening has one key and a retry is not sent twice.
function NoticeFields({ notice, sections }: { notice?: Notice; sections: Choice[] }) {
  const [clientKey] = useState(newKey);
  const [audience, setAudience] = useState<NoticeAudience>("everyone");
  return (
    <>
      <input type="hidden" name="clientKey" value={clientKey} />
      {!notice && <SelectField label="Send to" name="audience" options={choices(NOTICE_AUDIENCES).map((o) => (o.value === "sections" ? { ...o, label: "Chosen sections" } : o))} value={audience} onChange={(e) => setAudience(e.target.value as NoticeAudience)} />}
      {!notice && audience === "sections" && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Sections</legend>
          <div className="flex flex-wrap gap-2">
            {sections.map((s) => (
              <label key={s.value} className="relative flex min-h-11 cursor-pointer items-center rounded-lg border border-input px-3 text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:min-h-9">
                <input type="checkbox" name="sections" value={s.value} className="absolute inset-0 cursor-pointer opacity-0" />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <TextField label="Title" name="title" required maxLength={120} defaultValue={notice?.title} />
      <FormField label="Message" name="body"><Textarea id="body" name="body" required maxLength={4000} rows={6} defaultValue={notice?.body} /></FormField>
      <div className="grid sm:grid-cols-2">
        <CheckField label="Ask them to confirm" hint="You can see how many have" name="needsAck" defaultChecked={notice?.needsAck} />
        <CheckField label="Keep on top" name="pinned" defaultChecked={notice?.pinned} />
      </div>
    </>
  );
}

export function ReadNotice({ notice }: { notice: Notice }) {
  if (notice.needsAck ? notice.acknowledged : notice.read) return null;
  return <ActionButton size="sm" variant={notice.needsAck ? "default" : "outline"} action={readNotice.bind(null, notice._id, notice.needsAck)}><Check />{notice.needsAck ? "Confirm" : "Mark as read"}</ActionButton>;
}
