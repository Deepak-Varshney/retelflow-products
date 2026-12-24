import type { Metadata } from "next";
import { BookMarked, LibraryBig, Plus } from "lucide-react";
import { deleteBook, saveBook } from "@/actions/desk-library";
import { apiData } from "@/api/base";
import { LibraryDesk, ReturnButton } from "@/components/desk/two/library-desk";
import { MarginList } from "@/components/desk/two/shared";
import { ConfirmButton, DataList, EmptyState, FilterSelect, FormDialog, FormField, PageHeader, Pager, Panel, SearchInput, Segmented } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Me, Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, money, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Book, BookIssue, Institution, LibraryHome } from "@/lib/types";

export const metadata: Metadata = { title: "Library" };

const noIssues: Paged<BookIssue> = { items: [], total: 0, page: 1, limit: 25 };

function IssueLines({ rows, canReturn }: { rows: BookIssue[]; canReturn: boolean }) {
  return (
    <MarginList
      rows={rows.map((i) => ({
        key: i._id,
        left: <span className={i.daysLate > 0 ? "font-medium text-destructive" : undefined}>{shortDate(i.dueOn)}</span>,
        body: (
          <>
            <p className="truncate text-sm font-medium">{i.book.title}</p>
            <p className="text-xs text-muted-foreground">{i.borrower.name}, {i.borrower.detail}{i.daysLate > 0 && <span className="text-destructive"> {i.daysLate} {i.daysLate === 1 ? "day" : "days"} late{i.finePaise > 0 && `, ${money(i.finePaise)}`}</span>}</p>
          </>
        ),
        right: canReturn && <ReturnButton issue={i} />,
      }))}
    />
  );
}

async function Desk({ me, params }: { me: Me; params: Params }) {
  const manage = can(me, "library", "update");
  const today = todayIST();
  const overdueOnly = params.show !== "all";
  const [home, institution, issues] = await Promise.all([
    manage ? apiData<LibraryHome | null>("/home/library", null) : null,
    apiData<Institution | null>("/institution", null),
    apiData<Paged<BookIssue>>("/library/issues", noIssues, { status: "issued", overdue: overdueOnly ? 1 : undefined, page: params.page }),
  ]);
  return (
    <div className="grid gap-4">
      {home && (
        <p className="text-sm text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{home.titles.toLocaleString("en-IN")}</span> titles, <span className="font-medium text-foreground">{home.copies.toLocaleString("en-IN")}</span> copies, <span className="font-medium text-foreground">{home.issued.toLocaleString("en-IN")}</span> out with readers
        </p>
      )}
      {can(me, "students") && <Panel title="Issue and return"><LibraryDesk today={today} dueOn={addDays(today, institution?.libraryLoanDays ?? 14)} staffAllowed={can(me, "staff")} canIssue={can(me, "library", "create") && manage} /></Panel>}
      {home && home.dueToday.length > 0 && <Panel title="Due back today" flush><ul className="divide-y divide-[var(--rule)]">{home.dueToday.map((i) => <li key={i._id} className="flex items-center justify-between gap-3 px-4 py-2 lg:px-5"><span className="min-w-0"><span className="block truncate text-sm font-medium">{i.book.title}</span><span className="block text-xs text-muted-foreground">{i.borrower.name}, {i.borrower.detail}</span></span><ReturnButton issue={i} /></li>)}</ul></Panel>}
      <Panel title={overdueOnly ? "Overdue books" : "All books out"} flush action={<Segmented name="show" options={[{ value: "overdue", label: "Overdue" }, { value: "all", label: "All out" }]} className="mx-0 px-0" />}>
        {issues.items.length ? <IssueLines rows={issues.items} canReturn={manage} /> : <EmptyState icon={BookMarked} title={overdueOnly ? "Nothing is overdue" : "Every book is on the shelf"} />}
      </Panel>
      <Pager {...issues} />
    </div>
  );
}

function BookForm({ book, trigger }: { book?: Book; trigger: React.ReactElement }) {
  const input = (name: "title" | "author" | "isbn" | "category" | "shelf", label: string, required = false) => <FormField label={label} name={name}><Input id={name} name={name} defaultValue={book?.[name]} required={required} maxLength={200} className="h-9" /></FormField>;
  return (
    <FormDialog trigger={trigger} title={book ? "Edit book" : "Add book"} action={saveBook.bind(null, book?._id ?? null)} submitLabel={book ? "Save" : "Add book"} successMessage={book ? "Book saved" : "Book added"}>
      {input("title", "Title", true)}
      <div className="grid gap-4 sm:grid-cols-2">
        {input("author", "Author")}
        {input("isbn", "ISBN")}
        {input("category", "Category")}
        {input("shelf", "Shelf")}
        <FormField label="Copies" name="copies"><Input id="copies" name="copies" type="number" min={1} max={9999} defaultValue={book?.copies ?? 1} required className="h-9" /></FormField>
      </div>
    </FormDialog>
  );
}

async function Books({ me, params }: { me: Me; params: Params }) {
  const books = await apiData<Paged<Book>>("/library/books", { items: [], total: 0, page: 1, limit: 25 }, { q: params.q, available: params.available, page: params.page });
  const actions = (b: Book) => (
    <span className="inline-flex gap-1">
      {can(me, "library", "update") && <BookForm book={b} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
      {can(me, "library", "delete") && <ConfirmButton variant="ghost" size="sm" className="text-destructive" label="Delete" title={`Delete ${b.title}?`} text="Its past issues stay in the records." action={deleteBook.bind(null, b._id)} successMessage="Book deleted" />}
    </span>
  );
  const left = (b: Book) => <span className={b.available ? undefined : "text-warning"}>{b.available} of {b.copies}</span>;
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Title, author or ISBN" />
        <FilterSelect name="available" label="All books" options={[{ value: "1", label: "On the shelf" }]} />
        {can(me, "library", "create") && <span className="sm:ml-auto"><BookForm trigger={<Button size="lg"><Plus />Add book</Button>} /></span>}
      </div>
      <DataList
        rows={books.items}
        empty={<EmptyState icon={LibraryBig} title="No books found" text="Change the search, or add the first book." />}
        columns={[
          { key: "title", label: "Book", className: "whitespace-normal", render: (b) => <><span className="block font-medium">{b.title}</span><span className="text-xs text-muted-foreground">{b.author}</span></> },
          { key: "category", label: "Category", render: (b) => b.category || "-" },
          { key: "isbn", label: "ISBN", render: (b) => b.isbn || "-" },
          { key: "shelf", label: "Shelf", render: (b) => b.shelf || "-" },
          { key: "available", label: "On the shelf", align: "right", render: left },
          { key: "do", label: "", align: "right", render: actions },
        ]}
        card={(b) => (
          <>
            <div className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block font-medium">{b.title}</span><span className="text-xs text-muted-foreground">{[b.author, b.shelf && `Shelf ${b.shelf}`].filter(Boolean).join(", ")}</span></span><span className="shrink-0 text-sm tabular-nums">{left(b)}</span></div>
            <div className="mt-1 flex justify-end">{actions(b)}</div>
          </>
        )}
      />
      <Pager {...books} />
    </>
  );
}

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("library");
  const params = await searchParams;
  return (
    <>
      <PageHeader title="Library" />
      <Segmented name="tab" options={[{ value: "desk", label: "Desk" }, { value: "books", label: "Books" }]} className="mb-4" />
      {params.tab === "books" ? <Books me={me} params={params} /> : <Desk me={me} params={params} />}
    </>
  );
}
