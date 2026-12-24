import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { api } from "@/api/base";
import type { Paged } from "@/lib/base-types";
import type { StudentRef, StudentRow } from "@/lib/types";

/** Remembers the chosen child, so the bottom bar keeps showing the same one. */
export const CHILD_COOKIE = "child";

export const rememberedChild = async () => (await cookies()).get(CHILD_COOKIE)?.value;

const mine = cache(() => api<Paged<StudentRow>>("/students", { query: { limit: 20 } }));

export type Child = { ok: true; student: StudentRef; siblings: StudentRef[] } | { ok: false; message: string };

/** The student a family screen is about: the one in the address, then the last one chosen, then the first. */
export async function getChild(wanted?: string): Promise<Child> {
  const [result, remembered] = await Promise.all([mine(), rememberedChild()]);
  if (!result.success) return { ok: false, message: result.message };
  const children = result.data.items.toSorted((a, b) => a.name.localeCompare(b.name));
  const student = children.find((c) => c._id === wanted) ?? children.find((c) => c._id === remembered) ?? children[0];
  return student ? { ok: true, student, siblings: children } : { ok: false, message: "No student is linked to this login yet. Ask the school office to link one." };
}
