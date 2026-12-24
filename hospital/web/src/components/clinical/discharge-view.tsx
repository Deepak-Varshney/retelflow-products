"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, PenLine, Printer } from "lucide-react";
import { toast } from "sonner";
import { addDischargeAddendum, saveDischarge, signDischarge, type DischargeFields } from "@/actions/bedside";
import { checkAllergies } from "@/actions/consult";
import { Panel } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { date, dateTime, label, todayIST } from "@/lib/format";
import { DISCHARGE_TYPES, type Admission, type AllergyWarning, type DischargeSummary } from "@/lib/types";
import { safely } from "./act";
import { Addenda, AddendumSheet } from "./addenda";
import { AllergySheet } from "./allergy-sheet";
import { AllergyReasonSheet } from "./allergy-warnings";
import { SaveStatus, useAutosave } from "./autosave";
import { ActionBar, Notice, PatientPin } from "./frame";
import { missingIn, RxEditor, RxList } from "./rx-editor";
import { Chips, ClinicalSheet } from "./sheet";

type TextKey = "finalDiagnosis" | "presentingHistory" | "hospitalCourse" | "procedures" | "investigations" | "conditionAtDischarge" | "advice";
/** Limits match the server, which would cut longer text. */
const BEFORE: { key: TextKey; label: string; max: number; rows: number }[] = [
  { key: "finalDiagnosis", label: "Final diagnosis", max: 2000, rows: 2 },
  { key: "presentingHistory", label: "Why the patient came", max: 4000, rows: 3 },
  { key: "hospitalCourse", label: "What happened in hospital", max: 6000, rows: 5 },
  { key: "procedures", label: "Procedures", max: 3000, rows: 2 },
  { key: "investigations", label: "Tests and findings", max: 4000, rows: 3 },
  { key: "conditionAtDischarge", label: "Condition on leaving", max: 2000, rows: 2 },
];
const ADVICE = { key: "advice" as const, label: "Advice", max: 3000, rows: 3 };
const TYPES = DISCHARGE_TYPES.map((value) => ({ value, label: label(value) }));

const NOT_SENT = "Not signed. The latest text has not reached the server yet. Check your connection and try again.";

type Props = { admission: Admission; summary: DischargeSummary; editable: boolean };

export function DischargeView(props: Props) {
  return props.summary.status === "signed" || !props.editable ? <ReadSummary {...props} /> : <EditSummary {...props} />;
}

const Pin = ({ admission }: { admission: Admission }) => <PatientPin patient={admission.patient} back={{ href: `/bedside/${admission._id}`, label: "Back to bedside" }} meta={<span className="font-semibold">Discharge summary, {admission.ipdNo}</span>} />;

function ReadSummary({ admission, summary: s, editable }: Props) {
  const signed = s.status === "signed";
  return (
    <>
      <Pin admission={admission} />
      <div className="max-w-3xl space-y-4">
        {signed ? <Notice tone="success" icon={<CircleCheck />}><span className="font-semibold">Signed {dateTime(s.signedAt)}{s.signedBy && ` by ${s.signedBy.name}`}</span>. This summary is locked. Corrections go in an addendum.</Notice> : <Notice>This is a draft. The doctor has not signed it.</Notice>}
        <Panel>
          <div className="space-y-5">
            <Line title="Discharge">{label(s.dischargeType)}</Line>
            {BEFORE.map((f) => <Line key={f.key} title={f.label}>{s[f.key]}</Line>)}
            {s.items.length > 0 && <Line title="Medicines to take home"><RxList items={s.items} /></Line>}
            {s.allergyAck && <Line title="Reason given for the allergy warning">{s.allergyAck.reason}</Line>}
            <Line title="Advice">{s.advice}</Line>
            {s.followUpOn && <Line title="Follow-up">{date(s.followUpOn)}</Line>}
          </div>
        </Panel>
        <Addenda addenda={s.addenda} />
      </div>
      {signed && (
        <ActionBar>
          <div className="flex gap-2">
            {editable && <AddendumSheet patient={admission.patient} run={addDischargeAddendum.bind(null, admission._id)} className="h-12 flex-1" />}
            <Button size="lg" className="h-12 flex-1" nativeButton={false} render={<a href={`/print/discharge/${admission._id}`} target="_blank" rel="noreferrer" />}><Printer />Print summary</Button>
          </div>
        </ActionBar>
      )}
    </>
  );
}

function Line({ title, children }: { title: string; children: React.ReactNode }) {
  if (!children) return null;
  return <section><h2 className="font-sans text-sm font-normal tracking-normal text-muted-foreground">{title}</h2><div className="mt-1 leading-relaxed break-words whitespace-pre-line">{children}</div></section>;
}

function EditSummary({ admission, summary }: Props) {
  const router = useRouter();
  const [patient, setPatient] = useState(admission.patient);
  const { fields, edit, flush, state, error, discard, currentVersion } = useAutosave<DischargeFields>(
    { dischargeType: summary.dischargeType, finalDiagnosis: summary.finalDiagnosis, presentingHistory: summary.presentingHistory, hospitalCourse: summary.hospitalCourse, procedures: summary.procedures, investigations: summary.investigations, conditionAtDischarge: summary.conditionAtDischarge, items: summary.items, advice: summary.advice, followUpOn: summary.followUpOn },
    summary.version,
    (version, next) => saveDischarge(admission._id, version, next),
  );
  const [warnings, setWarnings] = useState<AllergyWarning[]>([]);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [allergyOpen, setAllergyOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signing, setSigning] = useState(false);
  const [problem, setProblem] = useState("");

  const ready = () => {
    setProblem("");
    if (patient.allergyStatus === "not_asked") return setAllergyOpen(true);
    if (!fields.finalDiagnosis.trim()) return setProblem("Write the final diagnosis before signing.");
    const gap = fields.items.find((i) => missingIn(i).length);
    if (gap) return setProblem(`${gap.name || "A medicine"} needs ${missingIn(gap).join(" and ")} before signing.`);
    setConfirmOpen(true);
  };

  const sign = async (withReason: boolean) => {
    if (signing) return;
    setProblem("");
    setSigning(true);
    if (!(await flush())) {
      setSigning(false);
      return setProblem(NOT_SENT);
    }
    const result = await safely(() => signDischarge(admission._id, currentVersion(), withReason ? reason.trim() : undefined));
    setSigning(false);
    if (result.success) {
      setConfirmOpen(false);
      setReasonOpen(false);
      toast.success(`Discharge summary signed for ${patient.name}`);
      return router.refresh();
    }
    const message = result.message ?? "Not signed. Try again.";
    if (/allergy warning/i.test(message)) {
      const check = await safely(() => checkAllergies(patient._id, fields.items.map(({ medicine, name }) => ({ medicine, name }))));
      setWarnings(check.data?.warnings ?? []);
      setConfirmOpen(false);
      setReasonOpen(true);
    } else if (/about allergies/i.test(message)) {
      setConfirmOpen(false);
      setAllergyOpen(true);
    }
    setProblem(message);
  };

  const box = (f: (typeof BEFORE)[number] | typeof ADVICE) => (
    <div key={f.key} className="grid gap-1.5">
      <label htmlFor={f.key} className="text-sm font-medium">{f.label}</label>
      <Textarea id={f.key} rows={f.rows} maxLength={f.max} value={fields[f.key]} onChange={(e) => edit({ [f.key]: e.target.value })} className="bg-card px-3 py-2.5 leading-relaxed" />
    </div>
  );

  return (
    <>
      <Pin admission={{ ...admission, patient }} />
      <div className="max-w-3xl space-y-5 pb-14 lg:pb-0">
        <div className="grid gap-1.5"><span className="text-sm font-medium">Type of discharge</span><Chips label="Type of discharge" value={fields.dischargeType} options={TYPES} onChange={(dischargeType) => edit({ dischargeType })} /></div>
        {BEFORE.map(box)}
        <div className="grid gap-1.5"><span className="text-sm font-medium">Medicines to take home</span><RxEditor items={fields.items} onChange={(items) => { edit({ items }); setWarnings([]); }} warnings={warnings} /></div>
        {box(ADVICE)}
        <div className="grid gap-1.5"><label htmlFor="d-follow" className="text-sm font-medium">Follow-up date</label><Input id="d-follow" type="date" min={todayIST()} value={fields.followUpOn ?? ""} onChange={(e) => edit({ followUpOn: e.target.value || null })} className="h-11 w-44 bg-card" /></div>
      </div>
      <ActionBar>
        {problem && !(problem === NOT_SENT && state === "saved") && <p role="alert" className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning">{problem}</p>}
        <div className="gap-4 sm:flex sm:items-center">
          <SaveStatus state={state} error={error} retry={flush} discard={discard} className="mb-1.5 sm:mb-0 sm:flex-1" />
          <Button size="lg" className="h-12 w-full text-base sm:w-auto sm:px-6" disabled={signing} onClick={ready}><PenLine />Sign summary</Button>
        </div>
      </ActionBar>
      <ClinicalSheet open={confirmOpen} onOpenChange={setConfirmOpen} title="Sign this summary?" description="It is locked after signing and billing can make the final bill." patient={patient} error={problem} pending={signing} submitLabel="Sign summary" onSubmit={() => sign(false)}>
        <p><span className="text-muted-foreground">Discharge: </span><span className="font-semibold">{label(fields.dischargeType)}</span></p>
        <p className="whitespace-pre-line">{fields.finalDiagnosis}</p>
        {fields.items.length > 0 && <div className="rounded-lg bg-raised p-3"><RxList items={fields.items} /></div>}
      </ClinicalSheet>
      <AllergySheet patient={patient} path={`/bedside/${admission._id}/discharge`} open={allergyOpen} onOpenChange={setAllergyOpen} onSaved={setPatient} reason="Allergies must be asked before you sign. Save the answer, then sign." />
      <AllergyReasonSheet patient={patient} warnings={warnings} open={reasonOpen} onOpenChange={setReasonOpen} reason={reason} onReason={setReason} pending={signing} error={problem} submitLabel="Sign summary" onSubmit={() => sign(true)} />
    </>
  );
}
