import { TriangleAlert } from "lucide-react";
import { label } from "@/lib/format";
import type { PatientBand } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The band a patient wears, used wherever a patient appears. Allergies sit in the clasp, in words.
 * They are never cut short: a long list wraps. Roles that may not see them get a plain clasp.
 */
export function Wristband({ patient, meta, size = "md" }: { patient: PatientBand; meta?: React.ReactNode; size?: "sm" | "md" }) {
  const small = size === "sm";
  const allergies = patient.allergyStatus === "listed" ? patient.allergies.map((a) => (a.severity === "severe" ? `${a.substance} (severe)` : a.substance)) : [];
  return (
    <div className={cn("flex w-full min-w-0 items-stretch overflow-hidden border border-input bg-card text-left text-card-foreground", small ? "rounded-[1.3rem]" : "band-in rounded-[1.7rem]")}>
      <span aria-hidden className={cn("grid shrink-0 place-items-center", small ? "w-7" : "w-9")}>
        <span className={cn("rounded-full border-2 border-input bg-background", small ? "size-2.5" : "size-3.5")} />
      </span>
      <div className={cn("min-w-0 flex-1 pr-2.5", small ? "py-1.5" : "py-2")}>
        <p className={cn("font-display leading-tight font-bold break-words", small ? "text-[0.95rem]" : "text-lg")}>{patient.name}</p>
        <p className={cn("flex flex-wrap gap-x-2.5 leading-snug text-muted-foreground tabular-nums", small ? "text-xs" : "text-sm")}>
          <span>{patient.uhid}</span>
          <span>{patient.age}, {label(patient.sex)}</span>
          {patient.bloodGroup && <span>{patient.bloodGroup}</span>}
        </p>
        {meta && <div className={cn("mt-0.5 leading-snug", small ? "text-xs" : "text-sm")}>{meta}</div>}
      </div>
      {patient.allergyStatus === "listed" ? (
        <div className={cn("flex max-w-[45%] min-w-0 items-center gap-1.5 bg-destructive text-on-danger", small ? "pr-2.5 pl-2 text-xs" : "pr-3 pl-2.5 text-sm")}>
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 py-1 leading-tight break-words"><span className="block">Allergy</span><span className="font-bold">{allergies.join(", ")}</span></span>
          <Stud small={small} className="border-on-danger/70" />
        </div>
      ) : patient.allergyStatus === "not_asked" ? (
        <div className={cn("my-1 mr-1 flex max-w-[34%] items-center gap-1.5 border-2 border-dashed border-warning text-warning", small ? "rounded-[1rem] px-2 text-xs" : "rounded-[1.4rem] px-2.5 text-sm")}>
          <span className="py-0.5 leading-tight font-medium">Allergies not asked</span>
        </div>
      ) : (
        <div className={cn("flex max-w-[34%] items-center gap-1.5 bg-raised", small ? "pr-2.5 pl-2 text-xs" : "pr-3 pl-2.5 text-sm")}>
          {patient.allergyStatus === "none_known" && <span className="py-1 leading-tight">No known allergies</span>}
          <Stud small={small} className="border-input" />
        </div>
      )}
    </div>
  );
}

const Stud = ({ small, className }: { small: boolean; className: string }) => <span aria-hidden className={cn("band-stud shrink-0 rounded-full border-2", small ? "size-2" : "size-2.5", className)} />;
