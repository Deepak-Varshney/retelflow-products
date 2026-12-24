import { cn } from "@/lib/utils";

/** The bottom bar of a one-job screen. The page around it needs `data-task`, which puts the dock away. */
export function TaskBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="glass sticky bottom-0 z-30 -mx-4 mt-5 border-t px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:bottom-4 lg:mx-0 lg:mb-4 lg:rounded-2xl lg:border lg:px-4 lg:pb-2.5 lg:shadow-[0_12px_32px_-18px_rgb(20_33_61/0.5)]">
      <div className={cn("mx-auto flex max-w-3xl items-center gap-3", className)}>{children}</div>
    </div>
  );
}
