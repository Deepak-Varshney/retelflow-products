import { NextResponse } from "next/server";
import { api } from "@/api/base";
import type { PublicDisplay } from "@/lib/types";

/** A small answer for the page to ask for, so slow phones do not download the page again. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const result = await api<PublicDisplay>(`/public/display/${encodeURIComponent((await params).code)}`);
  const body = result.success ? { data: result.data } : /not valid|is over/i.test(result.message) ? { ended: result.message } : {};
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
