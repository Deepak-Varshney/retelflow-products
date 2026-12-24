import type { Metadata } from "next";
import { Bus } from "lucide-react";
import { api } from "@/api/base";
import { Consent } from "@/components/family/consent";
import { FamilyScreen } from "@/components/family/screen";
import { BooksList } from "@/components/family/screens";
import { Detail } from "@/components/kit/layout";
import { Problem } from "@/components/mobile/problem";
import { Block, Line, Two } from "@/components/mobile/ruled";
import { clock, say } from "@/components/mobile/say";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { StudentDetail, StudentRef } from "@/lib/types";

export const metadata: Metadata = { title: "Child record" };

export default async function ParentChildPage({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  const me = await requireAccess("students");
  return (
    <FamilyScreen title="Child record" wanted={query.student} parentPath="/parent/child">
      {(student) => (
        <div className="grid gap-6">
          <Record student={student} />
          {can(me, "library") && <BooksList student={student} />}
        </div>
      )}
    </FamilyScreen>
  );
}

async function Record({ student }: { student: StudentRef }) {
  const result = await api<StudentDetail>(`/students/${student._id}`);
  if (!result.success) return <Problem title="The record did not load" message={result.message} />;
  const s = result.data;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="grid gap-6">
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="mb-3 text-[1.05rem] font-semibold">Record</h2>
          <dl className="grid grid-cols-2 gap-4">
            <Detail label="Class">{s.section?.label}</Detail>
            <Detail label="Roll no.">{s.rollNo}</Detail>
            <Detail label="Admission no.">{s.admissionNo}</Detail>
            <Detail label="Date of birth">{date(s.dob)}</Detail>
            <Detail label="Blood group">{s.bloodGroup}</Detail>
            <Detail label="Joined on">{date(s.admittedOn)}</Detail>
            <div className="col-span-2"><Detail label="Address">{s.address}</Detail></div>
            <div className="col-span-2"><Detail label="Medical note teachers can see">{s.medicalNote}</Detail></div>
          </dl>
          <p className="mt-4 border-t border-rule pt-3 text-[0.8125rem] text-muted-foreground">If something here is wrong, ask the school office to change it.</p>
        </section>
        <Block title="Family contacts">
          {s.guardians.map((g) => (
            <Line key={g._id}>
              <Two top={g.name} bottom={`${say(g.relation)}${g.isPrimary ? ", first contact" : ""}`} />
              <span className="shrink-0 text-sm tabular-nums">{g.phone}</span>
            </Line>
          ))}
        </Block>
      </div>
      <div className="grid gap-6">
        <section className="flex items-start gap-4 rounded-xl border bg-card p-4 sm:p-5">
          <Bus className="mt-0.5 size-6 shrink-0 text-primary" />
          {s.transport ? (
            <div className="min-w-0 flex-1">
              <h2 className="text-[1.05rem] font-semibold break-words">{s.transport.stop.name}</h2>
              <p className="text-sm text-muted-foreground">{s.transport.route.name}</p>
              <dl className="mt-3 grid grid-cols-2 gap-4">
                <div><dt className="text-[0.8125rem] text-muted-foreground">Morning</dt><dd className="font-display text-xl font-semibold tabular-nums">{clock(s.transport.stop.pickupTime) || "-"}</dd></div>
                <div><dt className="text-[0.8125rem] text-muted-foreground">Afternoon</dt><dd className="font-display text-xl font-semibold tabular-nums">{clock(s.transport.stop.dropTime) || "-"}</dd></div>
              </dl>
            </div>
          ) : (
            <div><h2 className="text-[1.05rem] font-semibold">Does not use the school bus</h2><p className="text-sm text-muted-foreground">Ask the office if you need a seat.</p></div>
          )}
        </section>
        <Consent student={s._id} dataConsent={s.dataConsent} apaarConsent={s.apaarConsent} by={s.dataConsentBy} at={s.dataConsentAt} />
      </div>
    </div>
  );
}
