import type { Metadata } from "next";
import { PhoneIncoming, Plus } from "lucide-react";
import { apiData } from "@/api/base";
import { EnquiryForm } from "@/components/desk/one/enquiry-form";
import { enquiryPeople, getInstitution, getSetup, load } from "@/components/desk/one/data";
import { CallButton, choices, say } from "@/components/desk/one/fields";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, Segmented, StatusBadge, type Tone } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { ENQUIRY_SOURCES, ENQUIRY_STAGES, TERMS, type EnquiryRow, type OfficeHome } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Enquiries" };

const STAGE_TONES: Record<string, Tone> = { new: "info", contacted: "brand", visit: "brand", applied: "warning", offered: "warning", enrolled: "success", lost: "default" };

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("enquiries");
  const { q, stage, source, due, page } = await searchParams;
  const [list, home, setup, institution, people] = await Promise.all([
    load<Paged<EnquiryRow>>("/enquiries", { q, stage: stage === "all" ? undefined : stage, source, due, page }),
    apiData<Pick<OfficeHome, "funnel">>("/home/office", { funnel: [] }),
    getSetup(),
    getInstitution(),
    enquiryPeople(me),
  ]);
  const counts = new Map(home.funnel.map((f) => [f.stage, f.count]));
  const today = todayIST();
  const add = can(me, "enquiries", "create") && <EnquiryForm levels={setup.levels} levelName={TERMS[institution.type].level} people={people} trigger={<Button size="lg"><Plus />New enquiry</Button>} />;
  const follow = (e: EnquiryRow) => (e.followUpOn ? <span className={cn("tabular-nums", e.followUpOn <= today && "rounded bg-(--marker) px-1.5 py-0.5 font-medium text-(--marker-foreground)")}>{e.followUpOn === today ? "Today" : shortDate(e.followUpOn)}</span> : "-");

  return (
    <>
      <PageHeader title="Enquiries" description="From the first call to a seat in class.">{add}</PageHeader>
      <Segmented name="stage" className="mb-3" options={[{ value: "all", label: "All" }, ...ENQUIRY_STAGES.map((s) => ({ value: s, label: counts.has(s) ? `${say(s)} ${counts.get(s)}` : say(s) }))]} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Search name, phone or number" />
        <FilterSelect name="due" label="Any follow-up" options={[{ value: "today", label: "Call today" }]} />
        <FilterSelect name="source" label="All sources" options={choices(ENQUIRY_SOURCES)} />
      </div>
      <DataList
        rows={list.items}
        href={(e) => `/enquiries/${e._id}`}
        empty={<EmptyState icon={PhoneIncoming} title={due ? "No calls due today" : "No enquiries here"} text={q || source || stage ? "Try another stage or clear the filters." : "Add the next phone call or walk-in, or share the enquiry link from Institution setup."} />}
        columns={[
          { key: "name", label: "Student", render: (e) => <span className="block">{e.studentName}<span className="block text-xs font-normal text-muted-foreground tabular-nums">{e.number}, {date(e.createdAt)}</span></span> },
          { key: "guardian", label: "Parent", render: (e) => <span className="block">{e.guardianName}<span className="block text-xs text-muted-foreground tabular-nums">{e.phone}</span></span> },
          { key: "level", label: TERMS[institution.type].level, render: (e) => e.level?.name ?? "-" },
          { key: "source", label: "Heard from", render: (e) => say(e.source), className: "hidden xl:table-cell" },
          { key: "stage", label: "Stage", render: (e) => <StatusBadge status={e.stage} tone={STAGE_TONES[e.stage]}>{say(e.stage)}</StatusBadge> },
          { key: "follow", label: "Follow-up", render: follow },
          { key: "owner", label: "Handled by", render: (e) => e.assignedTo?.name ?? "-", className: "hidden xl:table-cell" },
          { key: "call", label: "", align: "right", render: (e) => <CallButton phone={e.phone} name={e.guardianName} /> },
        ]}
        card={(e) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{e.studentName}</p>
              <p className="truncate text-sm text-muted-foreground">{e.guardianName}{e.level && `, ${e.level.name}`}</p>
              <p className="mt-1 text-sm">{e.followUpOn ? <>Follow-up {follow(e)}</> : <span className="text-muted-foreground">No follow-up set</span>}</p>
            </div>
            <StatusBadge status={e.stage} tone={STAGE_TONES[e.stage]}>{say(e.stage)}</StatusBadge>
          </div>
        )}
      />
      <Pager {...list} />
    </>
  );
}
