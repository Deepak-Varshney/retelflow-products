import "server-only";
import { notFound } from "next/navigation";
import { api, type Query } from "@/api/base";

/** The data a page cannot do without. A missing record shows the 404 page, any other failure the "try again" page. */
export async function load<T>(path: string, query?: Query): Promise<T> {
  const result = await api<T>(path, { query });
  if (result.success) return result.data;
  if (/not found|is not valid/i.test(result.message)) notFound();
  throw new Error(`GET ${path}: ${result.message}`);
}

export const EMPTY = { items: [], total: 0, page: 1, limit: 25 };
