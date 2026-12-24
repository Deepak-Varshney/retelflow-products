import type { Metadata } from "next";
import { Layers, Percent, Plus, Tags } from "lucide-react";
import { deleteHead, deleteStructure, generateInvoices, saveHead, setConcessionActive } from "@/actions/desk-fees";
import { apiData } from "@/api/base";
import { ConcessionForm } from "@/components/desk/two/concession-form";
import { loadSetup } from "@/components/desk/two/filters";
import { CheckLine, StudentLine } from "@/components/desk/two/shared";
import { StructureForm } from "@/components/desk/two/structure-form";
import { ActionButton, ConfirmButton, DataList, EmptyState, FilterSelect, FormDialog, FormField, PageHeader, Panel, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Me, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { TERMS, type AcademicSetup, type Concession, type FeeHead, type FeeStructure, type Institution } from "@/lib/types";

export const metadata: Metadata = { title: "Fee structures" };

type FeeSetup = { heads: FeeHead[]; structures: FeeStructure[] };

function HeadForm({ head, trigger }: { head?: FeeHead; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={head ? head.name : "Add fee head"} action={saveHead.bind(null, head?._id ?? null)}>
      <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={head?.name} placeholder="Tuition" required maxLength={60} className="h-9" /></FormField>
      <CheckLine name="rteExempt" defaultChecked={head?.rteExempt} hint="Students in the RTE fee category are never billed for this head.">Free for RTE students</CheckLine>
      {head && <CheckLine name="active" defaultChecked={head.active} hint="Turn off to stop using it in new structures and bills.">In use</CheckLine>}
    </FormDialog>
  );
}

function Structures({ me, fees, setup, term }: { me: Me; fees: FeeSetup; setup: AcademicSetup; term: (typeof TERMS)["school"] }) {
  const create = can(me, "fees", "create");
  const heads = fees.heads.filter((h) => h.active);
  const levels = setup.levels.map((l) => ({ value: l._id, label: term.level === "Semester" ? `${l.programme.name} ${l.name}` : l.name }));
  const form = { heads, levels, years: setup.years, year: setup.activeYear, levelsLabel: term.levels };
  const addButton = heads.length > 0 && <StructureForm {...form} trigger={<Button><Plus />New structure</Button>} />;
  if (!fees.structures.length)
    return <Panel><EmptyState icon={Layers} title="No fee structure yet" text={heads.length ? `Set the amounts and due dates once, then bill whole ${term.levels.toLowerCase()} in one go.` : "Start by adding fee heads such as Tuition and Exam in the Fee heads tab."}>{create && addButton}</EmptyState></Panel>;
  return (
    <>
      {create && <div className="mb-4">{addButton}</div>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {fees.structures.map((s) => {
          const ids = new Set(s.levels.map((l) => l._id));
          const students = setup.sections.filter((x) => x.year._id === s.year._id && x.status === "active" && ids.has(x.level._id)).reduce((sum, x) => sum + x.strength, 0);
          return (
            <Panel
              key={s._id}
              flush
              title={s.name}
              action={
                <span className="flex items-center gap-1">
                  {s.billed && <StatusBadge status="billed" tone="info">Billed</StatusBadge>}
                  {!s.billed && can(me, "fees", "update") && <StructureForm {...form} heads={fees.heads.filter((h) => h.active || s.installments.some((i) => i.lines.some((l) => l.head._id === h._id)))} structure={s} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                  {!s.billed && can(me, "fees", "delete") && <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Delete" title={`Delete ${s.name}?`} action={deleteStructure.bind(null, s._id)} successMessage="Structure deleted" />}
                </span>
              }
            >
              <p className="px-4 text-sm text-muted-foreground lg:px-5">{s.levels.map((l) => l.name).join(", ")}. {s.year.name}. <span className="font-medium text-foreground tabular-nums">{money(s.totalPaise)}</span> a year.</p>
              <ul className="mt-3 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                {s.installments.map((i) => (
                  <li key={i._id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 lg:px-5">
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="text-sm font-medium">{i.name} <span className="font-normal text-muted-foreground">due {date(i.dueDate)}</span></p>
                      <p className="text-xs text-muted-foreground tabular-nums">{[...i.lines.map((l) => `${l.head.name} ${money(l.amountPaise)}`), i.transportMonths > 0 && `${i.transportMonths} months of bus fee`].filter(Boolean).join(", ")}</p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">{money(i.totalPaise)}</span>
                    {create && (
                      <ConfirmButton
                        size="sm"
                        label="Bill students"
                        confirmLabel={`Bill up to ${students} students`}
                        title={`Bill ${i.name}?`}
                        text={`This makes invoices for up to ${students} students in ${s.levels.map((l) => l.name).join(", ")}. Anyone already billed is left alone. The amounts and dates of this structure cannot be changed afterwards.`}
                        action={generateInvoices.bind(null, s._id, i._id)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          );
        })}
      </div>
    </>
  );
}

function Heads({ me, heads }: { me: Me; heads: FeeHead[] }) {
  const actions = (h: FeeHead) => (
    <span className="inline-flex gap-1">
      {can(me, "fees", "update") && <HeadForm head={h} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
      {can(me, "fees", "delete") && <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Delete" title={`Delete ${h.name}?`} text="A head that is already used cannot be deleted. Turn it off instead." action={deleteHead.bind(null, h._id)} successMessage="Fee head deleted" />}
    </span>
  );
  return (
    <>
      {can(me, "fees", "create") && <div className="mb-4"><HeadForm trigger={<Button><Plus />Add fee head</Button>} /></div>}
      <DataList
        rows={heads}
        empty={<EmptyState icon={Tags} title="No fee heads yet" text="Add the names that appear on your fee bills, such as Tuition, Annual charges and Exam." />}
        columns={[
          { key: "name", label: "Fee head", render: (h) => <span className="font-medium">{h.name}</span> },
          { key: "rte", label: "RTE students", render: (h) => (h.rteExempt ? "Not billed" : "Billed") },
          { key: "active", label: "In use", render: (h) => (h.active ? "Yes" : "No") },
          { key: "do", label: "", align: "right", render: actions },
        ]}
        card={(h) => <div className="flex items-center justify-between gap-2"><span><span className="block font-medium">{h.name}</span><span className="text-xs text-muted-foreground">{h.rteExempt ? "Free for RTE" : "Billed to everyone"}{!h.active && ", not in use"}</span></span>{actions(h)}</div>}
      />
    </>
  );
}

async function Concessions({ me, heads }: { me: Me; heads: FeeHead[] }) {
  const rows = await apiData<Concession[]>("/fees/concessions", []);
  const amount = (c: Concession) => (c.kind === "percent" ? `${c.percent}%` : money(c.amountPaise));
  const toggle = (c: Concession) => can(me, "fees", "update") && <ActionButton variant="ghost" size="sm" action={setConcessionActive.bind(null, c._id, !c.active)}>{c.active ? "Stop" : "Start again"}</ActionButton>;
  return (
    <>
      {can(me, "fees", "create") && <div className="mb-4"><ConcessionForm heads={heads.filter((h) => h.active)} /></div>}
      <DataList
        rows={rows}
        empty={<EmptyState icon={Percent} title="No concessions yet" text="Record sibling, merit or staff concessions here. They come off every new invoice." />}
        columns={[
          { key: "student", label: "Student", render: (c) => <StudentLine student={c.student} /> },
          { key: "on", label: "On", render: (c) => c.head?.name ?? "All heads except transport" },
          { key: "amount", label: "Concession", align: "right", render: amount },
          { key: "reason", label: "Reason", className: "whitespace-normal", render: (c) => <>{c.reason}<span className="block text-xs text-muted-foreground">{c.createdBy}, {c.year.name}</span></> },
          { key: "active", label: "Status", render: (c) => <StatusBadge status={c.active ? "active" : "stopped"} /> },
          { key: "do", label: "", align: "right", render: toggle },
        ]}
        card={(c) => (
          <>
            <div className="flex items-start justify-between gap-3"><StudentLine student={c.student} /><span className="font-medium tabular-nums">{amount(c)}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{c.head?.name ?? "All heads except transport"}. {c.reason}</p>
            <div className="mt-1 flex items-center justify-between"><StatusBadge status={c.active ? "active" : "stopped"} />{toggle(c)}</div>
          </>
        )}
      />
    </>
  );
}

export default async function StructuresPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("fees");
  const { tab, year } = await searchParams;
  const [fees, setup, institution] = await Promise.all([
    apiData<FeeSetup>("/fees/setup", { heads: [], structures: [] }, { year }),
    loadSetup(),
    apiData<Institution | null>("/institution", null),
  ]);
  return (
    <>
      <PageHeader title="Fee structures" description="What each class pays and when." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented name="tab" options={[{ value: "structures", label: "Structures" }, { value: "heads", label: "Fee heads" }, { value: "concessions", label: "Concessions" }]} />
        {!tab && setup.years.length > 1 && <FilterSelect name="year" label="This year" options={setup.years.filter((y) => y.status !== "active").map((y) => ({ value: y._id, label: y.name }))} />}
      </div>
      {tab === "heads" ? <Heads me={me} heads={fees.heads} /> : tab === "concessions" ? <Concessions me={me} heads={fees.heads} /> : <Structures me={me} fees={fees} setup={setup} term={TERMS[institution?.type ?? "school"]} />}
    </>
  );
}
