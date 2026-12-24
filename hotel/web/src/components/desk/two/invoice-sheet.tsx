import { Letterhead } from "@/components/kit";
import { addDays, date, money, shortDate } from "@/lib/format";
import { LABELS, type Invoice, type InvoiceLine } from "@/lib/types";
import { cn } from "@/lib/utils";
import { percent } from "./helpers";

/** Paper stays white with dark ink on screen and in print, also when the app is in dark mode. */
const PAPER = {
  "--card": "#FFFFFF",
  "--card-foreground": "#2A1A1C",
  "--foreground": "#2A1A1C",
  "--muted": "#F1F2F2",
  "--muted-foreground": "#5C4C4F",
  "--border": "#CFC9CA",
  "--brand": "#7C1F32",
  "--destructive": "#B9300A",
  colorScheme: "light",
} as React.CSSProperties;

type Line = InvoiceLine & { to: string };

/** Nights at the same price print as one line, so a long stay still fits one page. The sums do not change. */
function joinNights(lines: InvoiceLine[]): Line[] {
  const out: Line[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    const same = last && addDays(last.to, 1) === line.date && last.description === line.description && last.sac === line.sac && last.rateBps === line.rateBps && last.unitPaise === line.unitPaise && last.discountPaise * line.qty === line.discountPaise * last.qty;
    if (!same) out.push({ ...line, to: line.date });
    else {
      last.to = line.date;
      for (const key of ["qty", "discountPaise", "taxablePaise", "cgstPaise", "sgstPaise", "totalPaise"] as const) last[key] += line[key];
    }
  }
  return out;
}

const plain = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cell = "border border-border px-1.5 py-1 align-top";
const num = `${cell} text-right tabular-nums whitespace-nowrap`;
const head = "border border-border bg-muted px-1.5 py-1 text-left font-semibold";

export function InvoiceSheet({ invoice: i, logoUrl, hotelName }: { invoice: Invoice; logoUrl?: string; hotelName: string }) {
  const taxed = i.kind !== "bill" && Boolean(i.seller.gstin);
  const note = i.kind === "credit_note";
  const lines = joinNights(i.lines);
  const t = i.totals;
  const discount = i.lines.some((l) => l.discountPaise > 0);
  const buyer = i.billTo;

  return (
    <article style={PAPER} className="print-sheet relative mx-auto w-full max-w-[52rem] rounded-xl border bg-card p-4 text-[11px] leading-snug text-card-foreground sm:p-8">
      <Letterhead org={{ name: i.seller.legalName, address: i.seller.address, state: i.seller.address.includes(i.seller.stateName) ? "" : i.seller.stateName, phone: i.seller.phone, email: i.seller.email, gstin: i.seller.gstin, logoUrl }} title={LABELS[i.kind]}>
        {!note && <p className="text-[10px] text-muted-foreground">Original for recipient</p>}
        {hotelName !== i.seller.legalName && <p className="mt-1 text-[11px]">{hotelName}</p>}
      </Letterhead>

      {i.status === "cancelled" && <p className="mb-3 rounded-md border-2 border-destructive px-3 py-1.5 text-center text-sm font-semibold text-destructive">Cancelled. A credit note was issued for the full amount.</p>}

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <div>
          <p className="text-muted-foreground">Bill to</p>
          <p className="mt-0.5 text-sm font-semibold">{buyer.company || buyer.name}</p>
          {buyer.company && buyer.name && <p>Guest: {buyer.name}</p>}
          {buyer.address && <p>{buyer.address}</p>}
          {buyer.stateName && <p>State: {buyer.stateName}{buyer.stateCode && ` (${buyer.stateCode})`}</p>}
          {buyer.gstin && <p className="font-medium">GSTIN: {buyer.gstin}</p>}
        </div>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-0.5 sm:justify-self-end print:justify-self-end">
          <Fact name={note ? "Credit note no." : i.kind === "bill" ? "Bill no." : "Invoice no."}><b>{i.number}</b></Fact>
          <Fact name="Date">{date(i.date)}</Fact>
          {i.againstNumber && <Fact name="Against invoice">{i.againstNumber}</Fact>}
          {i.stay && <Fact name="Booking">{i.stay.reservationNumber}</Fact>}
          {i.roomNumber && <Fact name="Room">{i.roomNumber}</Fact>}
          {i.stay && <Fact name="Stay">{date(i.stay.checkIn)} to {date(i.stay.checkOut)}</Fact>}
          {taxed && <Fact name="Place of supply">{i.placeOfSupply}</Fact>}
          {taxed && <Fact name="Reverse charge">No</Fact>}
        </dl>
      </div>
      {note && i.reason && <p className="mt-3">Reason: {i.reason}</p>}

      <div className="mt-4 overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[40rem] border-collapse print:min-w-0">
          <thead>
            <tr>
              <th className={cn(head, "w-7")}>No.</th><th className={head}>Description</th><th className={head}>SAC</th><th className={cn(head, "text-right")}>Qty</th><th className={cn(head, "text-right")}>Rate (₹)</th>
              {discount && <th className={cn(head, "text-right")}>Discount</th>}
              <th className={cn(head, "text-right")}>{taxed ? "Taxable" : "Amount"}</th>
              {taxed && <><th className={cn(head, "text-right")}>CGST</th><th className={cn(head, "text-right")}>SGST</th><th className={cn(head, "text-right")}>Total (₹)</th></>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, n) => (
              <tr key={n} className="break-inside-avoid">
                <td className={cell}>{n + 1}</td>
                <td className={cell}>{l.description}<span className="block text-[10px] text-muted-foreground">{shortDate(l.date)}{l.to !== l.date && ` to ${shortDate(l.to)}`}</span></td>
                <td className={cell}>{l.sac}</td><td className={num}>{l.qty}</td><td className={num}>{plain(l.unitPaise)}</td>
                {discount && <td className={num}>{l.discountPaise ? plain(l.discountPaise) : ""}</td>}
                <td className={num}>{plain(l.taxablePaise)}</td>
                {taxed && <><td className={num}>{plain(l.cgstPaise)}<span className="block text-[10px] text-muted-foreground">{percent(l.rateBps / 2)}</span></td><td className={num}>{plain(l.sgstPaise)}<span className="block text-[10px] text-muted-foreground">{percent(l.rateBps / 2)}</span></td><td className={num}>{plain(l.totalPaise)}</td></>}
              </tr>
            ))}
          </tbody>
          <tfoot className="font-semibold">
            <tr>
              <td className={cell} colSpan={discount ? 6 : 5}>Total</td>
              <td className={num}>{plain(t.taxablePaise)}</td>
              {taxed && <><td className={num}>{plain(t.cgstPaise)}</td><td className={num}>{plain(t.sgstPaise)}</td><td className={num}>{plain(t.totalPaise - t.roundOffPaise)}</td></>}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1.5fr_1fr] print:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0">
          <p className="text-muted-foreground">Amount in words</p>
          <p className="font-medium">{i.amountInWords}</p>
          {taxed && i.taxSummary.length > 0 && (
            <table className="mt-3 w-full border-collapse text-[10px]">
              <thead><tr><th className={head}>SAC</th><th className={cn(head, "text-right")}>GST</th><th className={cn(head, "text-right")}>Taxable</th><th className={cn(head, "text-right")}>CGST</th><th className={cn(head, "text-right")}>SGST</th></tr></thead>
              <tbody>{i.taxSummary.map((s) => <tr key={`${s.sac}-${s.rateBps}`}><td className={cell}>{s.sac}</td><td className={num}>{percent(s.rateBps)}</td><td className={num}>{plain(s.taxablePaise)}</td><td className={num}>{plain(s.cgstPaise)}</td><td className={num}>{plain(s.sgstPaise)}</td></tr>)}</tbody>
            </table>
          )}
          {i.payments.length > 0 && (
            <div className="mt-3">
              <p className="text-muted-foreground">Payments</p>
              <ul>{i.payments.map((p, n) => <li key={n} className="flex justify-between gap-3"><span>{shortDate(p.date)}, {p.kind === "refund" ? "Refund, " : ""}{p.method === "credit" ? "Pay later" : LABELS[p.method]}{p.reference && `, ${p.reference}`}</span><span className="tabular-nums">{p.kind === "refund" ? "-" : ""}{plain(p.amountPaise)}</span></li>)}</ul>
            </div>
          )}
        </div>
        <dl className="content-start self-start border border-border">
          <Sum name={taxed ? "Taxable value" : "Amount"} value={plain(t.taxablePaise)} />
          {taxed && <><Sum name="CGST" value={plain(t.cgstPaise)} /><Sum name="SGST" value={plain(t.sgstPaise)} /></>}
          {t.roundOffPaise !== 0 && <Sum name="Round off" value={plain(t.roundOffPaise)} />}
          <div className="flex justify-between gap-3 border-y border-border bg-muted px-2 py-1.5 text-sm font-semibold"><dt>{note ? "Credit total" : "Grand total"}</dt><dd className="tabular-nums">{money(t.totalPaise)}</dd></div>
          {!note && <><Sum name="Paid" value={plain(t.paidPaise)} /><Sum name="Balance" value={plain(t.balancePaise)} /></>}
        </dl>
      </div>

      <footer className="mt-8 flex break-inside-avoid items-end justify-between gap-6">
        <div className="w-40 border-t border-foreground/60 pt-1 text-muted-foreground">Guest signature</div>
        <div className="text-right"><p>For {i.seller.legalName}</p><p className="mt-8 border-t border-foreground/60 pt-1 text-muted-foreground">Authorised signatory</p></div>
      </footer>
    </article>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return <><dt className="text-muted-foreground">{name}</dt><dd>{children}</dd></>;
}

function Sum({ name, value }: { name: string; value: string }) {
  return <div className="flex justify-between gap-3 px-2 py-1"><dt className="text-muted-foreground">{name}</dt><dd className="tabular-nums">{value}</dd></div>;
}
