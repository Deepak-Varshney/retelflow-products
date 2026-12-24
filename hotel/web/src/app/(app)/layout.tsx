import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/app-shell";
import { getMe } from "@/lib/session";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [me, jar] = await Promise.all([getMe(), cookies()]);
  return (
    <AppShell me={me} narrow={jar.get("nav")?.value === "narrow"}>
      {children}
    </AppShell>
  );
}
