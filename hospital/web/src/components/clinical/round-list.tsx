import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import type { RoundCard } from "@/lib/types";
import { readings } from "./util";
import { takenBy } from "./vitals-view";
import { Wristband } from "./wristband";

const Badges = ({ card: { overdueDoses, dueDoses, newResults, admission } }: { card: RoundCard }) => (
  <>
    {overdueDoses > 0 && <StatusBadge status="overdue">{overdueDoses} overdue</StatusBadge>}
    {dueDoses > 0 && <StatusBadge status="due">{dueDoses} due</StatusBadge>}
    {newResults > 0 && <StatusBadge status="info" tone="info">{newResults} new {newResults === 1 ? "result" : "results"}</StatusBadge>}
    {admission.status === "discharge_ready" && <StatusBadge status="discharge_ready" />}
  </>
);

export function RoundRow({ card }: { card: RoundCard }) {
  const { admission } = card;
  return (
    <Link href={`/bedside/${admission._id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-raised lg:px-5 lg:hover:bg-raised">
      <span className="w-14 shrink-0 font-display text-base font-bold break-words">{admission.bed.label}</span>
      <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{admission.patient.name}</span><span className="block text-xs text-muted-foreground">{admission.patient.uhid}, day {admission.dayCount}</span></span>
      <span className="flex flex-col items-end gap-1"><Badges card={card} /></span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** Every admitted patient as their band, bed first, grouped by ward. */
export function RoundList({ cards }: { cards: RoundCard[] }) {
  const wards = [...new Map(cards.map((c) => [c.admission.ward._id, c.admission.ward.name]))];
  return (
    <div className="space-y-7">
      {wards.map(([id, name]) => (
        <section key={id}>
          <h2 className="mb-3 text-base font-bold">{name}</h2>
          <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {cards.filter((c) => c.admission.ward._id === id).map((card) => {
              const { admission, latestVitals } = card;
              return (
                <li key={admission._id}>
                  <Link href={`/bedside/${admission._id}`} className="press flex h-full flex-col rounded-2xl border bg-card p-3 lg:hover:border-input">
                    <div className="mb-2.5 flex flex-wrap items-center gap-2 px-1"><span className="mr-auto font-display text-xl font-extrabold">{admission.bed.label}</span><Badges card={card} /></div>
                    <Wristband patient={admission.patient} size="sm" meta={`Day ${admission.dayCount}, ${admission.doctor.name}`} />
                    <p className="mt-2.5 px-1 text-sm text-muted-foreground">
                      {latestVitals ? <><span className="text-foreground tabular-nums">{readings(latestVitals).slice(0, 4).map((r) => `${r.label} ${r.value}`).join(", ")}</span><br />{takenBy(latestVitals)}</> : "No vitals recorded yet"}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
