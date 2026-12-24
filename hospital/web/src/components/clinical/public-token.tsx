"use client";

import { Phone } from "lucide-react";
import { date, time } from "@/lib/format";
import type { PublicTokenStatus } from "@/lib/types";
import { useLiveJson } from "./live-json";
import { TokenNumber } from "./token-number";
import { clock } from "./util";

const SAYS: Record<PublicTokenStatus["status"], { title: string; text: string }> = {
  booked: { title: "Check in at reception", text: "You get your token when you reach the hospital." },
  waiting: { title: "Please wait", text: "" },
  in_consult: { title: "It is your turn", text: "Please go in now." },
  on_hold: { title: "You are on hold", text: "Come back to the waiting area when you are done. The doctor will call you again." },
  skipped: { title: "Your token was called", text: "Please tell reception you are here. They will put you back in the queue." },
  done: { title: "This visit is done", text: "Thank you. You can close this page." },
  cancelled: { title: "This visit was cancelled", text: "Call the hospital if this is not right." },
  no_show: { title: "This visit was missed", text: "Call the hospital to book again." },
};

/** What a person waiting needs to know, and nothing about why they came. */
export function PublicToken({ code, first }: { code: string; first: PublicTokenStatus }) {
  const { data: t, stale, ended } = useLiveJson(`/t/${encodeURIComponent(code)}/status`, first, 15);
  const says = SAYS[t.status];
  const waiting = t.status === "waiting";
  const title = waiting ? (t.ahead === 0 ? "You are next" : `${t.ahead} ${t.ahead === 1 ? "person" : "people"} before you`) : says.title;
  const text = waiting ? (t.ahead === 0 ? "Stay near the room." : t.aboutMinutes ? `About ${t.aboutMinutes} minutes. This is a rough guess and can change.` : "") : says.text;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-6">
      <p className="font-display text-base font-bold break-words">{t.hospitalName}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">Hello {t.firstName}</p>

      <section className="mt-5 overflow-hidden rounded-[1.75rem] bg-strap text-on-strap" aria-live="polite">
        <div className="px-5 pt-5 pb-5">
          <p className="text-sm text-on-strap-muted">Your token</p>
          <TokenNumber value={t.tokenLabel ?? (t.slot ? clock(t.slot) : "Not given yet")} className={t.tokenLabel ? "text-[clamp(3.5rem,24vw,6rem)] leading-none" : "text-3xl leading-tight"} />
        </div>
        <div className="bg-strap-deep px-5 py-4">
          <p className="font-display text-xl leading-tight font-bold">{title}</p>
          {text && <p className="mt-1 text-on-strap-muted">{text}</p>}
        </div>
      </section>

      <dl className="mt-3 grid grid-cols-2 gap-3 [&>div]:rounded-2xl [&>div]:bg-card [&>div]:p-4 [&_dd]:font-display [&_dd]:font-bold [&_dt]:text-sm [&_dt]:text-muted-foreground">
        <div><dt>Now with doctor</dt><dd className="text-2xl">{t.nowServing ? <TokenNumber value={t.nowServing} /> : "No one"}</dd></div>
        <div><dt>Room</dt><dd className="text-2xl break-words">{t.room || "Ask reception"}</dd></div>
        <div className="col-span-2"><dt>Doctor</dt><dd className="text-lg break-words">{t.doctorName}</dd><p className="text-sm text-muted-foreground">{date(t.date)}{t.slot && `, booked for ${clock(t.slot)}`}</p></div>
      </dl>

      <div className="mt-auto pt-6">
        {t.hospitalPhone && <a href={`tel:${t.hospitalPhone}`} className="press flex min-h-12 items-center justify-center gap-2 rounded-xl border border-input bg-card font-semibold"><Phone className="size-4" />Call the hospital</a>}
        <p role="status" className="mt-3 text-center text-sm text-muted-foreground">{ended || (stale ? `No connection. This was right at ${time(t.updatedAt)}.` : `Updated ${time(t.updatedAt)}. This page updates by itself.`)}</p>
      </div>
    </main>
  );
}
