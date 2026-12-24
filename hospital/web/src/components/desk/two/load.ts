import "server-only";
import { notFound } from "next/navigation";
import { api, type Query } from "@/api/base";

/**
 * The main data of a page. A failed load shows the error page with Try again, because an
 * empty stock or results list would look like a fact.
 */
export async function load<T>(path: string, query?: Query): Promise<T> {
  const result = await api<T>(path, { query });
  if (result.success) return result.data;
  if (/not found|not valid/i.test(result.message)) notFound();
  throw new Error(`GET ${path}: ${result.message}`);
}
