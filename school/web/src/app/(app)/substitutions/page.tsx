import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { CoverButtons } from "@/components/desk/one/cover-buttons";
import { load } from "@/components/desk/one/data";
import { LinkButton } from "@/components/desk/one/fields";
import { Ledger, LedgerRow } from "@/components/desk/one/ledger";
import { DateFilter, EmptyState, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { CoverNeed } from "@/lib/types";

export const metadata: Metadata = { title: "Covers" };

export default async function SubstitutionsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("timetable", "update");
  const today = todayIST();
  const { date = today } = await searchParams;
  const needs = await load<CoverNeed[]>("/substitutions", { date });
  const open = needs.filter((n) => !n.substitution).length;
  const away = [...new Map(needs.map((n) => [n.absentTeacher._id, n.absentTeacher.name])).values()];
  const order = [...needs].sort((a, b) => a.period - b.period || a.section.label.localeCompare(b.section.label));

  return (
    <>
      <PageHeader title="Covers" description={needs.length ? `${weekdayDate(date)}. ${open ? `${open} of ${needs.length} lessons still need a teacher` : "Every lesson is covered"}. Away: ${away.join(", ")}` : weekdayDate(date)}>
        <DateFilter fallback={today} />
      </PageHeader>
      {order.length ? (
        <Ledger>
          {order.map((n) => (
            <LedgerRow
              key={`${n.section._id}:${n.period}`}
              mark={<>{n.period}<span className="block text-xs leading-none font-normal text-muted-foreground">{n.start}</span></>}
              title={`${n.section.label}, ${n.subject.name}`}
              text={`${n.absentTeacher.name} is away`}
              action={<CoverButtons need={n} editable={can(me, "timetable", "update")} />}
            />
          ))}
        </Ledger>
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={CheckCircle2} title="No lessons need cover" text="A lesson shows here when its teacher has approved leave or is marked absent.">
            {can(me, "staff_attendance") && <LinkButton href={`/staff-attendance?date=${date}`} variant="outline">Staff attendance</LinkButton>}
          </EmptyState>
        </div>
      )}
    </>
  );
}
