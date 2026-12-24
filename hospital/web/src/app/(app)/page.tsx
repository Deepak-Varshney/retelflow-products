import { redirect } from "next/navigation";
import { homeFor } from "@/lib/nav";
import { getMe } from "@/lib/session";

export default async function Home() {
  redirect(homeFor(await getMe()));
}
