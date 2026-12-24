import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { api, apiData, type Query } from "@/api/base";
import type { Me, Paged, User } from "@/lib/base-types";
import { can } from "@/lib/can";
import type { AcademicSetup, Institution, StaffRow } from "@/lib/types";

/** The data, the 404 page, or the error page. A failed call never looks like an empty list. */
export async function load<T>(path: string, query?: Query): Promise<T> {
  const result = await api<T>(path, { query });
  if (result.success) return result.data;
  if (/^not found\.?$|is not valid$/i.test(result.message)) notFound();
  throw new Error(result.message);
}

export const getInstitution = cache(() => load<Institution>("/institution"));
export const getSetup = cache((year?: string) => load<AcademicSetup>("/academics/setup", { year }));

/** Staff for a select. The API gives 100 at most per page. */
export const activeStaff = cache(async (me: Me, kind?: "teaching"): Promise<StaffRow[]> => {
  if (!can(me, "staff")) return [];
  const query = { status: "active", kind, limit: 100 };
  const first = await apiData<Paged<StaffRow>>("/staff", { items: [], total: 0, page: 1, limit: 100 }, query);
  if (first.total <= first.items.length) return first.items;
  const pages = Math.ceil(first.total / 100);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => apiData<Paged<StaffRow>>("/staff", { ...first, items: [] }, { ...query, page: i + 2 })));
  return [first, ...rest].flatMap((p) => p.items);
});

/** Who an enquiry can be given to. Only roles that may list logins see everyone. */
export async function enquiryPeople(me: Me) {
  const mine = { value: me._id, label: `${me.name} (you)` };
  if (!can(me, "users")) return [mine];
  const users = await apiData<Paged<User>>("/users", { items: [], total: 0, page: 1, limit: 100 }, { status: "active", limit: 100 });
  const others = users.items.filter((u) => u._id !== me._id && !["student", "parent", "teacher"].includes(u.role?.key ?? ""));
  return [mine, ...others.map((u) => ({ value: u._id, label: u.name }))];
}
