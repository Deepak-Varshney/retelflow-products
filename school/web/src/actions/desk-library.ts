"use server";

import { api, mutate } from "@/api/base";
import { field, refuse, seg, whole } from "@/components/desk/two/action-utils";
import type { Paged } from "@/lib/base-types";
import type { BookIssue } from "@/lib/types";

const PATHS = ["/library"];

export async function loansOf(borrower: string): Promise<BookIssue[]> {
  const result = await api<Paged<BookIssue>>("/library/issues", { query: { borrower, status: "issued", limit: 50 } });
  return result.success ? result.data.items : [];
}

export async function issueBook(input: { book: string; borrowerKind: "student" | "staff"; borrower: string; dueOn: string }) {
  return mutate("/library/issues", "POST", input, PATHS);
}

export async function returnBook(id: string, status: "returned" | "lost", finePaid: boolean) {
  return mutate(`/library/issues/${seg(id)}/return`, "POST", { status, finePaid }, PATHS);
}

export async function saveBook(id: string | null, form: FormData) {
  const copies = whole(field(form, "copies"));
  if (copies < 1) return refuse("Enter at least one copy.");
  const body = { ...Object.fromEntries(["title", "author", "isbn", "category", "shelf"].map((key) => [key, field(form, key)])), copies };
  return mutate(id ? `/library/books/${seg(id)}` : "/library/books", id ? "PATCH" : "POST", body, PATHS);
}

export async function deleteBook(id: string) {
  return mutate(`/library/books/${seg(id)}`, "DELETE", undefined, PATHS);
}
