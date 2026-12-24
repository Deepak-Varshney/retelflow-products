import type { Metadata } from "next";
import { BedDouble, Plus } from "lucide-react";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { loadLogins } from "@/components/desk/two/logins";
import { AddBeds, BedChip, WardForm } from "@/components/desk/two/ward-forms";
import { WARD_TYPE_TEXT } from "@/components/desk/two/ward-text";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Ward, WardBoard } from "@/lib/types";

export const metadata: Metadata = { title: "Wards and beds" };

export default async function WardsPage() {
  const me = await requireAccess("beds");
  const editWard = can(me, "beds", "update") && can(me, "settings", "update");
  const create = can(me, "beds", "create");
  const [wards, board, staff] = await Promise.all([load<Ward[]>("/wards"), load<WardBoard>("/beds/board"), editWard || create ? loadLogins(me) : null]);
  const beds = new Map(board.wards.map((w) => [w._id, w.beds]));
  const total = wards.filter((w) => w.active).reduce((sum, w) => sum + w.bedCount, 0);
  const taxed = Boolean(me.org.gstin);
  return (
    <>
      <PageHeader title="Wards and beds" description={wards.length ? `${total} beds in use. Open a bed to rename, block or remove it.` : undefined}>
        {create && <WardForm staff={staff} trigger={<Button size="lg"><Plus />Add ward</Button>} />}
      </PageHeader>
      {!wards.length ? <div className="rounded-xl border bg-card"><EmptyState icon={BedDouble} title="No wards yet" text="Add a ward, then its beds, to start admitting patients." /></div> : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {wards.map((w) => {
            const rows = beds.get(w._id) ?? [];
            const roomTax = w.ratePaise > 500_000 && !["icu", "ccu", "iccu", "nicu"].includes(w.type);
            return (
              <Panel
                key={w._id}
                title={<span className="flex flex-wrap items-center gap-2">{w.name}{!w.active && <StatusBadge status="inactive">Not in use</StatusBadge>}</span>}
                action={<span className="flex gap-1">{create && w.active && <AddBeds ward={w} trigger={<Button size="sm" variant="outline"><Plus />Beds</Button>} />}{editWard && <WardForm ward={w} staff={staff} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}</span>}
              >
                <p className="text-sm"><span className="font-display text-lg font-semibold">{money(w.ratePaise)}</span> a day<span className="text-muted-foreground">, {[WARD_TYPE_TEXT[w.type], w.floor, `${w.bedCount} ${w.bedCount === 1 ? "bed" : "beds"}`].filter(Boolean).join(", ")}</span></p>
                {roomTax && taxed && <p className="mt-1 text-xs text-muted-foreground">5% GST is added, because the rate is above ₹5,000 a day.</p>}
                <p className="mt-1 text-xs text-muted-foreground">{w.nurses.length ? `Nurses: ${w.nurses.map((n) => n.name).join(", ")}` : "No nurses set for this ward"}</p>
                {rows.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{rows.map((b) => <BedChip key={b._id} bed={b} editable={can(me, "beds", "update")} removable={can(me, "beds", "delete")} />)}</div>}
                {!rows.length && w.active && <p className="mt-4 text-sm font-medium text-warning">No beds yet, so nobody can be admitted here.</p>}
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
