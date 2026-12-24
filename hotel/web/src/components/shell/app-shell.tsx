"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell, ChevronsLeft, LayoutGrid, LogOut, Moon, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import { BrandMark } from "@/components/brand";
import { Avatar } from "@/components/kit/avatar";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Me } from "@/lib/base-types";
import { dockFor, visibleNav, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** The most specific match wins, so /students/new does not also light up a shorter link. */
function activeHref(pathname: string, items: NavItem[]) {
  return items
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

const groups = (items: NavItem[]) => [...new Set(items.map((item) => item.group))].map((name) => ({ name, items: items.filter((item) => item.group === name) }));

export function AppShell({ me, narrow: startNarrow, children }: { me: Me; narrow: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const nav = visibleNav(me);
  const active = activeHref(pathname, nav);
  const [narrow, setNarrow] = useState(startNarrow);
  const [more, setMore] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");
  const toggleNarrow = () => {
    document.cookie = `nav=${narrow ? "wide" : "narrow"};path=/;max-age=31536000;samesite=lax`;
    setNarrow(!narrow);
  };

  const dock = dockFor(me);
  const dockIndex = dock.findIndex((item) => item.href === active);
  const slots = dock.length + 1;

  return (
    <div className="flex min-h-dvh">
      <aside className={cn("no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-shell text-shell-foreground transition-[width] duration-200 lg:flex", narrow ? "w-[4.5rem]" : "w-60")}>
        <Link href="/" className="flex h-16 items-center gap-3 px-4" aria-label="Home">
          <BrandMark />
          {!narrow && <span className="min-w-0 truncate font-display text-[0.95rem] font-semibold text-foreground">{me.org.name}</span>}
        </Link>
        <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
          {groups(nav).map((group) => (
            <div key={group.name} className="mt-4 first:mt-1">
              {narrow ? <div className="mx-2 mb-2 border-t" /> : <div className="mb-1 px-3 text-xs text-muted-foreground">{group.name}</div>}
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  title={narrow ? item.label : undefined}
                  aria-current={item.href === active ? "page" : undefined}
                  className={cn("press flex h-9 items-center gap-3 rounded-lg px-3 text-sm hover:bg-muted", item.href === active && "bg-shell-active font-medium text-shell-active-foreground hover:bg-shell-active", narrow && "justify-center px-0")}
                >
                  <item.icon className="size-[1.1rem] shrink-0" />
                  {narrow ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-1 border-t p-3">
          <button type="button" onClick={toggleNarrow} aria-label={narrow ? "Expand menu" : "Collapse menu"} className="press grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-muted">
            <ChevronsLeft className={cn("size-4 transition-transform", narrow && "rotate-180")} />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print glass sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-1 border-b px-4 pt-[env(safe-area-inset-top)] lg:h-16 lg:px-8">
          <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2.5 lg:hidden" aria-label="Home">
            <BrandMark className="size-8" />
            <span className="truncate font-display text-[0.95rem] font-semibold">{me.org.name}</span>
          </Link>
          <div className="ml-auto flex items-center">
            <button type="button" onClick={toggleTheme} aria-label="Switch light or dark" className="press hidden size-10 cursor-pointer place-items-center rounded-full hover:bg-muted lg:grid">
              <Sun className="size-[1.15rem] dark:hidden" />
              <Moon className="hidden size-[1.15rem] dark:block" />
            </button>
            <Link href="/notifications" aria-label={me.unread ? `Notifications, ${me.unread} unread` : "Notifications"} className="press relative grid size-11 place-items-center rounded-full hover:bg-muted">
              <Bell className="size-[1.15rem]" />
              {me.unread > 0 && <span className="absolute top-2 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.65rem] font-semibold text-background tabular-nums">{me.unread > 9 ? "9+" : me.unread}</span>}
            </Link>
            <Link href="/account" className="press ml-1 flex items-center gap-2.5 rounded-full lg:rounded-lg lg:px-2 lg:py-1.5 lg:hover:bg-muted" aria-label="Your account">
              <Avatar name={me.name} src={me.photoUrl} />
              <span className="hidden text-left leading-tight lg:block">
                <span className="block text-sm font-medium">{me.name}</span>
                <span className="block text-xs text-muted-foreground">{me.roleName}</span>
              </span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[90rem] flex-1 px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:px-8 lg:pt-7 lg:pb-12">{children}</main>
      </div>

      <nav aria-label="Main" className="no-print glass fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border p-1.5 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.35)] lg:hidden">
        <div className="relative grid" style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}>
          <span
            aria-hidden
            className={cn("absolute inset-y-0 left-0 rounded-xl bg-shell-active transition-[transform,opacity] duration-300 ease-arrive", dockIndex < 0 && "opacity-0")}
            style={{ width: `${100 / slots}%`, transform: `translateX(${Math.max(dockIndex, 0) * 100}%)` }}
          />
          {dock.map((item) => (
            <Link key={item.href} href={item.href} aria-current={item.href === active ? "page" : undefined} className={cn("press relative flex h-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl text-[0.65rem] leading-none tracking-tight text-muted-foreground", item.href === active && "font-medium text-shell-active-foreground")}>
              <item.icon className="size-5" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setMore(true)} className="press relative flex h-[3.25rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[0.65rem] leading-none tracking-tight text-muted-foreground">
            <LayoutGrid className="size-5" />
            More
          </button>
        </div>
      </nav>

      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="bottom" className="max-h-[85dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="pb-0">
            <SheetTitle>{me.name}</SheetTitle>
            <span className="text-sm text-muted-foreground">{me.roleName}</span>
          </SheetHeader>
          <div className="overflow-y-auto px-4 pb-4">
            {groups(nav).map((group) => (
              <section key={group.name} className="mb-5">
                <h3 className="mb-2 text-xs font-normal tracking-normal text-muted-foreground">{group.name}</h3>
                <div className="grid grid-cols-3 gap-2">
                  {group.items.map((item) => (
                    <Link key={item.href} href={item.href} onClick={() => setMore(false)} className={cn("press flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl bg-muted p-2 text-center text-xs", item.href === active && "bg-shell-active font-medium text-shell-active-foreground")}>
                      <item.icon className="size-5" />
                      {item.label}
                    </Link>
                  ))}
                </div>
              </section>
            ))}
            <div className="grid grid-cols-3 gap-2 border-t pt-4 text-xs">
              <button type="button" onClick={toggleTheme} className="press flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl hover:bg-muted"><Moon className="size-4" />Theme</button>
              <Link href="/account" onClick={() => setMore(false)} className="press flex min-h-12 items-center justify-center gap-2 rounded-xl hover:bg-muted"><UserRound className="size-4" />Account</Link>
              <a href="/logout" className="press flex min-h-12 items-center justify-center gap-2 rounded-xl text-destructive hover:bg-muted"><LogOut className="size-4" />Sign out</a>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
