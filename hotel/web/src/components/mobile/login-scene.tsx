import { cn } from "@/lib/utils";

const FLOORS = [4, 3, 2, 1];
/** Rooms whose guests are in for the night, so the hook is empty. */
const OUT = new Set(["401", "304", "302", "207", "203", "205", "102", "106"]);

/** The key rack behind the night desk. Decoration only. */
export function LoginScene({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("night-wall relative overflow-hidden", className)}>
      <div className="absolute top-1/2 left-1/2 grid w-max -translate-x-1/2 -translate-y-1/2 gap-4 lg:gap-7">
        {FLOORS.map((floor) => (
          <div key={floor} className="relative flex gap-4 rounded-lg bg-black/20 px-5 pt-3 pb-4 shadow-[inset_0_2px_10px_rgb(0_0_0/0.4),0_1px_0_rgb(255_255_255/0.07)] lg:gap-6 lg:px-7">
            {Array.from({ length: 7 }, (_, i) => {
              const number = `${floor}0${i + 1}`;
              const out = OUT.has(number);
              return (
                <span key={number} className={cn("relative grid h-16 w-12 place-items-center rounded-t-2xl rounded-b-md font-display text-lg font-bold lg:h-20 lg:w-[3.75rem] lg:text-2xl", out ? "text-[#e0b45c]/45" : "bg-linear-170 from-[#f0cf86] via-[#c2923a] to-[#8f6620] text-[#2a1a1c] shadow-[0_8px_12px_-6px_rgb(0_0_0/0.7)]", number === "204" && "tag-swing")}>
                  <span className={cn("absolute top-2 size-2.5 rounded-full", out ? "border-2 border-[#e0b45c]/60" : "bg-[#32131b]")} />
                  <span className="pt-4">{number}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(80%_70%_at_60%_20%,transparent_30%,rgb(36_19_24/0.72)_100%)]" />
    </div>
  );
}
