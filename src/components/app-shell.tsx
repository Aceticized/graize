"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Blocks,
  CalendarDays,
  Clock,
  House,
  LogOut,
  MessageCircle,
  NotebookPen,
  UserRound,
  Users,
} from "lucide-react";

import { signOut } from "@/actions/auth";
import { AgentHeartbeat } from "@/components/projects/agent-heartbeat";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const DESKTOP_GROUPS = [
  {
    label: "My tools",
    items: [
      { href: "/home", label: "Home", icon: House },
      { href: "/projects", label: "Projects", icon: Blocks },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/time", label: "Time", icon: Clock },
      { href: "/notes", label: "Notes", icon: NotebookPen },
    ],
  },
  {
    label: "My school",
    items: [
      { href: "/classrooms", label: "Classes", icon: Users },
      { href: "/messages", label: "Messages", icon: MessageCircle },
    ],
  },
] as const;

const MOBILE_ITEMS = [
  {
    href: "/home",
    label: "Home",
    icon: House,
    matches: ["/home", "/projects", "/calendar", "/time", "/notes"],
  },
  { href: "/classrooms", label: "Classes", icon: Users, matches: ["/classrooms"] },
  { href: "/messages", label: "Messages", icon: MessageCircle, matches: ["/messages"] },
  { href: "/profile", label: "Profile", icon: UserRound, matches: ["/profile"] },
] as const;

function isActivePath(pathname: string, href: string) {
  if (href === "/home") return pathname === "/home";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function matchesSection(pathname: string, prefixes: readonly string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

type AppShellProps = {
  profile: Profile;
  localMode: boolean;
  children: React.ReactNode;
};

export function AppShell({ profile, localMode, children }: AppShellProps) {
  const pathname = usePathname();
  const isEditor = /^\/projects\/[^/]+$/.test(pathname);

  if (isEditor) {
    return (
      <div className="min-h-dvh bg-[#dfe3e8] text-ink">
        <AgentHeartbeat />
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-hidden border-r-4 border-[#2B46C7] bg-sky p-5 text-white lg:flex">
        <div
          aria-hidden="true"
          className="dot-grid pointer-events-none absolute inset-0 opacity-50"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 top-16 size-40 rounded-full bg-sun/90"
        />

        <div className="relative z-10 px-1 pt-1">
          <Logo inverted href="/home" />
        </div>

        <nav
          aria-label="Main navigation"
          className="relative z-10 mt-8 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto"
        >
          {DESKTOP_GROUPS.map((group, groupIndex) => (
            <div key={group.label}>
              <div className="flex items-center justify-between px-3">
                <p className="text-xs font-extrabold text-white/75">
                  {group.label}
                </p>
                {groupIndex === 0 && localMode && (
                  <span
                    title="Saved on this computer"
                    className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-ink shadow-[0_2px_0_rgba(43,42,76,0.25)]"
                  >
                    Local
                  </span>
                )}
              </div>
              <div className="mt-2.5 space-y-1.5">
                {group.items.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl px-3.5 py-3 text-base font-extrabold transition focus-visible:ring-4 focus-visible:ring-white",
                        active
                          ? "bg-sun text-ink shadow-[0_4px_0_#E0A800]"
                          : "text-white/90 hover:bg-white/15 hover:text-white",
                      )}
                    >
                      <Icon
                        className="size-5"
                        strokeWidth={active ? 2.8 : 2.2}
                        aria-hidden="true"
                      />
                      {item.label}
                      {active && (
                        <span
                          className="ml-auto size-2 rounded-full bg-ink"
                          aria-hidden="true"
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative z-10 mt-auto pt-5">
          <div className="flex items-center gap-3 rounded-[22px] border-2 border-white/25 bg-white/15 p-3">
            <Link
              href="/profile"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:ring-4 focus-visible:ring-white"
            >
              <Avatar profile={profile} size="md" className="ring-2 ring-white/50" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-extrabold text-white">
                  {profile.name}
                </span>
                <span className="block truncate text-xs font-bold text-white/70">
                  @{profile.username}
                </span>
              </span>
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-white/80 transition hover:bg-white/20 hover:text-white focus-visible:ring-4 focus-visible:ring-white"
              >
                <LogOut className="size-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b-2 border-line bg-paper/95 px-4 py-3 backdrop-blur-md lg:hidden">
          <Logo href="/home" />
          <Link
            href="/profile"
            aria-label="My profile"
            className="rounded-full focus-visible:ring-4 focus-visible:ring-sun"
          >
            <Avatar profile={profile} size="sm" />
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
          {children}
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Main navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-4 px-3 py-1">
            {MOBILE_ITEMS.map((item) => {
              const active = matchesSection(pathname, item.matches);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-0.5 px-1 py-1.5 text-[11px] font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
                    active ? "text-ink" : "text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-9 w-12 place-items-center rounded-2xl transition",
                      active ? "bg-sky text-white shadow-[0_3px_0_#2B46C7]" : "text-muted",
                    )}
                  >
                    <Icon
                      className="size-5"
                      strokeWidth={active ? 2.8 : 2.2}
                      aria-hidden="true"
                    />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      <AgentHeartbeat />
    </div>
  );
}
