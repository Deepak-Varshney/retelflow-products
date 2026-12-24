import { api } from "@/api/base";
import { dateTime, label } from "@/lib/format";
import type { Addendum, HospitalSettings, MedicineOption, PatientBand, RxItem } from "@/lib/types";
import { ROUTE_LABELS } from "./util";

/** The generic name of each listed medicine, for printing. A prescription line stores only the picked name. */
export async function genericNames(items: RxItem[]): Promise<Map<string, string>> {
  const picked = [...new Map(items.flatMap((i) => (i.medicine ? [[i.medicine, i.name] as const] : [])))];
  const found = await Promise.all(picked.map(async ([id, name]) => {
    const result = await api<MedicineOption[]>("/medicines/search", { query: { q: name } });
    return [id, result.success ? (result.data.find((m) => m._id === id)?.generic ?? "") : ""] as const;
  }));
  return new Map(found);
}

/** Generic in capitals, then the brand. A medicine typed by hand prints as typed, in capitals. */
export function RxTable({ items, generics }: { items: RxItem[]; generics: Map<string, string> }) {
  if (!items.length) return null;
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full border-collapse text-sm">
        <thead><tr className="border-y text-left text-xs">{["", "Medicine", "Dose", "How often", "For"].map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {items.map((i, at) => {
            const generic = (i.medicine && generics.get(i.medicine)) || "";
            const same = !generic || generic.toLowerCase() === i.name.toLowerCase();
            return (
              <tr key={at} className="break-inside-avoid border-b align-top">
                <td className="w-6 py-2 pr-2 tabular-nums">{at + 1}</td>
                <td className="py-2 pr-3"><p className="font-bold break-words">{(same ? i.name : generic).toUpperCase()} {i.strength}</p>{!same && <p>{i.name}</p>}<p className="text-xs">{[i.form !== "other" && label(i.form), ROUTE_LABELS[i.route]].filter(Boolean).join(", ")}</p>{i.instructions && <p className="mt-0.5">{i.instructions}</p>}</td>
                <td className="py-2 pr-3">{i.dose}</td>
                <td className="py-2 pr-3">{i.frequency}{i.timing && <span className="block text-xs">{i.timing}</span>}</td>
                <td className="py-2 whitespace-nowrap">{i.durationDays ? `${i.durationDays} ${i.durationDays === 1 ? "day" : "days"}` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PrintFacts({ facts }: { facts: [string, React.ReactNode][] }) {
  return <dl className="mb-5 grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2 print:grid-cols-2">{facts.filter(([, v]) => v).map(([name, value]) => <div key={name} className="grid grid-cols-[5.5rem_1fr] gap-2"><dt className="text-muted-foreground">{name}</dt><dd className="font-medium break-words">{value}</dd></div>)}</dl>;
}

export const allergyText = (p: PatientBand) => (p.allergyStatus === "listed" ? p.allergies.map((a) => (a.reaction ? `${a.substance} (${a.reaction})` : a.substance)).join(", ") : p.allergyStatus === "none_known" ? "None known" : "Not asked");

export function PrintText({ title, children }: { title: string; children: React.ReactNode }) {
  if (!children) return null;
  return <section className="mb-4 text-sm"><h2 className="mb-0.5 font-sans text-xs font-medium tracking-normal text-muted-foreground">{title}</h2><div className="leading-relaxed break-words whitespace-pre-line">{children}</div></section>;
}

export function PrintAddenda({ addenda }: { addenda: Addendum[] }) {
  if (!addenda.length) return null;
  return <PrintText title="Added after signing"><ul className="space-y-2">{addenda.map((a) => <li key={a._id} className="border-l-2 pl-3"><p>{a.text}</p><p className="text-xs">{a.by.name}, {dateTime(a.at)}</p></li>)}</ul></PrintText>;
}

export function PrintFooter({ settings }: { settings: HospitalSettings }) {
  return settings.printFooter ? <footer className="mt-8 border-t pt-3 text-center text-xs whitespace-pre-line text-muted-foreground">{settings.printFooter}</footer> : null;
}

