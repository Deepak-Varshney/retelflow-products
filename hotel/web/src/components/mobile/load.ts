import "server-only";
import { notFound } from "next/navigation";
import { api, type Query } from "@/api/base";

/** Data a page cannot do without. A missing record shows "not found"; anything else shows the page's Try again screen. */
export async function load<T>(path: string, query?: Query): Promise<T> {
  const result = await api<T>(path, { query });
  if (result.success) return result.data;
  if (/not found/i.test(result.message)) notFound();
  throw new Error(result.message);
}
