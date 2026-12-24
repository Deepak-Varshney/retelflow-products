"use client";

import { useState } from "react";
import { ChartArea, Panel } from "@/components/kit";
import { shortDate } from "@/lib/format";
import type { OwnerHome } from "@/lib/types";
import { cn } from "@/lib/utils";

const VIEWS = [{ key: "revenue", label: "Income" }, { key: "occupancy", label: "Occupancy" }] as const;

export function TrendChart({ trend }: { trend: OwnerHome["trend"] }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("revenue");
  const data = trend.map((t) => ({ label: shortDate(t.date), revenue: t.revenuePaise, occupancy: Math.round(t.occupancyBps / 100) }));
  return (
    <Panel
      title="Last 14 days"
      action={
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {VIEWS.map((v) => <button key={v.key} type="button" aria-pressed={v.key === view} onClick={() => setView(v.key)} className={cn("press h-9 cursor-pointer rounded-md px-3 text-sm text-muted-foreground lg:h-7", v.key === view && "bg-card font-medium text-foreground shadow-xs")}>{v.label}</button>)}
        </div>
      }
    >
      {data.length ? (
        <ChartArea key={view} data={data} series={[{ key: view, label: view === "revenue" ? "Room income" : "Rooms sold", color: view === "revenue" ? "var(--chart-1)" : "var(--chart-2)" }]} format={view === "revenue" ? "money" : "percent"} height={210} />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">The chart starts after the first night audit.</p>
      )}
    </Panel>
  );
}
