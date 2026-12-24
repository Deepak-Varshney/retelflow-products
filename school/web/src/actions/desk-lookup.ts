"use server";

import { api } from "@/api/base";
import type { PickerOption } from "@/components/kit/picker";
import type { Paged } from "@/lib/base-types";
import type { Book, StaffRow, StudentRow } from "@/lib/types";

export async function findStudents(query: string): Promise<PickerOption[]> {
  const result = await api<Paged<StudentRow>>("/students", { query: { q: query, limit: 8 } });
  if (!result.success) return [];
  return result.data.items.map((s) => ({ value: s._id, label: s.name, hint: [s.section?.label, s.admissionNo].filter(Boolean).join(", ") }));
}

export async function findStaff(query: string): Promise<PickerOption[]> {
  const result = await api<Paged<StaffRow>>("/staff", { query: { q: query, status: "active", limit: 8 } });
  if (!result.success) return [];
  return result.data.items.map((s) => ({ value: s._id, label: s.name, hint: s.designation || s.staffNo }));
}

/** Only books with a copy on the shelf. */
export async function findBooks(query: string): Promise<PickerOption[]> {
  const result = await api<Paged<Book>>("/library/books", { query: { q: query, available: 1, limit: 8 } });
  if (!result.success) return [];
  return result.data.items.map((b) => ({ value: b._id, label: b.title, hint: [b.author, b.shelf && `Shelf ${b.shelf}`, `${b.available} left`].filter(Boolean).join(", ") }));
}
