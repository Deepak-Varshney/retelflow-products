"use client";

import { useRef, useState, useTransition } from "react";
import { BookOpen } from "lucide-react";
import { toast } from "sonner";
import { issueBook, loansOf, returnBook } from "@/actions/desk-library";
import { findBooks, findStaff, findStudents } from "@/actions/desk-lookup";
import { FormField, Picker, ResponsiveDialog, type PickerOption } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money, shortDate } from "@/lib/format";
import type { BookIssue } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One tap when the book is on time. A late book asks about the fine first. */
export function ReturnButton({ issue, onDone }: { issue: BookIssue; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [finePaid, setFinePaid] = useState(false);
  const [pending, start] = useTransition();
  const run = (status: "returned" | "lost") =>
    start(async () => {
      const result = await returnBook(issue._id, status, finePaid);
      if (!result.success) return void toast.error(result.message ?? "That was not saved. Try again.");
      toast.success(status === "lost" ? `${issue.book.title} marked as lost` : `${issue.book.title} returned`);
      setOpen(false);
      onDone?.();
    });
  return (
    <span className="inline-flex gap-1">
      <ResponsiveDialog trigger={<Button variant="ghost" size="sm">Lost</Button>} title={issue.book.title} description={issue.finePaise > 0 ? `${issue.daysLate} days late. The fine is ${money(issue.finePaise)}.` : `With ${issue.borrower.name}`} open={open} onOpenChange={setOpen}>
        <div className="grid gap-4 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {issue.finePaise > 0 && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><Checkbox checked={finePaid} onCheckedChange={(v) => setFinePaid(v)} />Fine of {money(issue.finePaise)} collected</label>}
          <p className="text-sm text-muted-foreground">Marking it lost takes one copy off the shelf count.</p>
          <div className="flex gap-2 sm:justify-end">
            <Button variant="destructive" size="lg" className="flex-1 sm:flex-none" disabled={pending} onClick={() => run("lost")}>Mark lost</Button>
            <Button size="lg" className="flex-1 sm:flex-none" disabled={pending} onClick={() => run("returned")}>Returned</Button>
          </div>
        </div>
      </ResponsiveDialog>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => (issue.finePaise > 0 ? setOpen(true) : run("returned"))}>Return</Button>
    </span>
  );
}

/** Choose a person once, then see what they hold, take books back and give new ones. */
export function LibraryDesk({ dueOn, today, staffAllowed, canIssue }: { dueOn: string; today: string; staffAllowed: boolean; canIssue: boolean }) {
  const [kind, setKind] = useState<"student" | "staff">("student");
  const [person, setPerson] = useState<PickerOption | null>(null);
  const [loans, setLoans] = useState<BookIssue[] | null>(null);
  const [book, setBook] = useState<PickerOption | null>(null);
  const [due, setDue] = useState(dueOn);
  const [round, setRound] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const current = useRef("");

  const load = async (id: string) => {
    const found = await loansOf(id);
    if (current.current === id) setLoans(found);
  };
  const choose = (o: PickerOption | null) => {
    current.current = o?.value ?? "";
    setPerson(o);
    setLoans(null);
    setBook(null);
    setError("");
    if (!o) return;
    void load(o.value);
    setTimeout(() => document.getElementById("desk-book")?.focus(), 50);
  };
  const issue = () => {
    if (!person || !book) return;
    setError("");
    start(async () => {
      const result = await issueBook({ book: book.value, borrowerKind: kind, borrower: person.value, dueOn: due });
      if (!result.success) return setError(result.message ?? "The book was not issued. Try again.");
      toast.success(`${book.label} issued to ${person.label}`);
      setBook(null);
      setRound((n) => n + 1);
      await load(person.value);
      setTimeout(() => document.getElementById("desk-book")?.focus(), 50);
    });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:gap-8">
      <div className="grid content-start gap-4">
        {staffAllowed && (
          <div role="radiogroup" aria-label="Borrower" className="inline-flex justify-self-start rounded-lg bg-muted p-1">
            {(["student", "staff"] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); choose(null); }} className={cn("press h-10 cursor-pointer rounded-md px-4 text-sm text-muted-foreground lg:h-8", kind === k && "bg-card font-medium text-foreground shadow-xs")}>{k === "student" ? "Student" : "Staff"}</button>
            ))}
          </div>
        )}
        <FormField label={kind === "student" ? "Student" : "Staff member"} name="desk-person">
          <Picker key={kind} name="desk-person" search={kind === "student" ? findStudents : findStaff} placeholder={kind === "student" ? "Name or admission number" : "Name or phone"} onPick={choose} />
        </FormField>
        {canIssue && person && (
          <form onSubmit={(e) => { e.preventDefault(); issue(); }} className="grid gap-4">
            <FormField label="Book to issue" name="desk-book"><Picker key={round} name="desk-book" search={findBooks} placeholder="Title, author or ISBN" onPick={(o) => { setBook(o); if (o) setTimeout(() => document.getElementById("desk-issue")?.focus(), 50); }} /></FormField>
            <div className="flex items-end gap-3">
              <FormField label="Return by" name="desk-due" className="flex-1"><Input id="desk-due" type="date" min={today} value={due} onChange={(e) => e.target.value && setDue(e.target.value)} className="h-9" /></FormField>
              <Button id="desk-issue" type="submit" size="lg" disabled={!book || pending} className="flex-1">{pending ? "Issuing" : "Issue book"}</Button>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </form>
        )}
      </div>

      <div className="min-w-0 lg:border-l lg:border-[var(--rule)] lg:pl-8">
        {!person && <p className="flex items-center gap-3 py-4 text-sm text-muted-foreground"><BookOpen className="size-5 shrink-0" />Choose a person to see the books they have.</p>}
        {person && (
          <>
            <p className="text-sm font-medium">{loans ? (loans.length ? `${person.label} has ${loans.length} ${loans.length === 1 ? "book" : "books"}` : `${person.label} has no books`) : `Looking up ${person.label}`}</p>
            <ul className="mt-2 divide-y divide-[var(--rule)]">
              {loans?.map((l) => (
                <li key={l._id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><span className="block truncate text-sm">{l.book.title}</span><span className={cn("block text-xs text-muted-foreground", l.daysLate > 0 && "text-destructive")}>{l.daysLate > 0 ? `${l.daysLate} days late, fine ${money(l.finePaise)}` : `Return by ${shortDate(l.dueOn)}`}</span></span>
                  {canIssue && <ReturnButton issue={l} onDone={() => load(person.value)} />}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
