import type { Doctor, QueueBoard } from "@/lib/types";
import { clock } from "./text";
import { roomLabel } from "@/lib/format";

export type DoctorOption = { _id: string; name: string; department: string; room: string; waiting: number; onLeave: boolean; hours: string };

/** Doctors for a walk-in today: those sitting today first, those on leave last. */
export function doctorOptions(doctors: Doctor[], today: string, board?: QueueBoard): DoctorOption[] {
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const rank = (d: DoctorOption) => (d.onLeave ? 2 : d.hours ? 0 : 1);
  return doctors
    .map((d) => ({
      _id: d._id,
      name: d.name,
      department: d.department,
      room: d.room,
      waiting: board?.doctors.find((q) => q.doctor._id === d._id)?.waiting.length ?? 0,
      onLeave: d.leaves.some((l) => l.date === today),
      hours: d.schedule.filter((b) => b.day === day).map((b) => `${clock(b.from)} to ${clock(b.to)}`).join(", "),
    }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Radios, so the arrow keys move between doctors. */
export function DoctorChoice({ doctors, defaultDoctor }: { doctors: DoctorOption[]; defaultDoctor?: string }) {
  const open = doctors.filter((d) => !d.onLeave);
  const chosen = open.some((d) => d._id === defaultDoctor) ? defaultDoctor : open.length === 1 ? open[0]._id : undefined;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">Doctor</legend>
      {!doctors.length && <p className="text-sm text-muted-foreground">No doctors are set up yet. An admin can add them under Doctors.</p>}
      <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-input p-1">
        {doctors.map((d) => (
          <label key={d._id} className="relative flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-sm hover:bg-muted has-checked:bg-brand-soft has-checked:text-brand has-disabled:cursor-not-allowed has-disabled:opacity-55 has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input type="radio" name="doctor" value={d._id} required disabled={d.onLeave} defaultChecked={d._id === chosen} className="absolute inset-0 cursor-pointer opacity-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{d.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{[d.department, d.room && roomLabel(d.room), d.onLeave ? "On leave today" : d.hours || "No hours set for today"].filter(Boolean).join(", ")}</span>
            </span>
            {!d.onLeave && <span className="shrink-0 text-right text-xs text-muted-foreground"><span className="block font-display text-base leading-tight font-semibold text-foreground tabular-nums">{d.waiting}</span>waiting</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
