import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Blocks,
  CalendarDays,
  Clock,
  MessageCircle,
  NotebookPen,
  Users,
} from "lucide-react";

import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Home",
};

const TOOLS = [
  {
    href: "/projects",
    title: "Projects",
    description: "Build real DeepSeek AI agents with blocks, then watch them work in a tiny office.",
    action: "Open projects",
    icon: Blocks,
    className:
      "border-[#D95738] bg-clay-soft text-ink shadow-[0_6px_0_#D95738]",
    iconClassName: "bg-clay text-white",
    mutedClassName: "text-ink/75",
  },
  {
    href: "/calendar",
    title: "Calendar",
    description: "Remember plans, events, and to-dos.",
    action: "Open calendar",
    icon: CalendarDays,
    className:
      "border-[#E0A800] bg-sun-soft text-ink shadow-[0_6px_0_#E0A800]",
    iconClassName: "bg-acid text-ink",
    mutedClassName: "text-ink/75",
  },
  {
    href: "/time",
    title: "Time",
    description: "Check the clock, start a timer, or set an alarm.",
    action: "Open time",
    icon: Clock,
    className:
      "border-[#2B46C7] bg-sky text-white shadow-[0_6px_0_#2B46C7]",
    iconClassName: "bg-sun text-ink",
    mutedClassName: "text-white/85",
  },
  {
    href: "/notes",
    title: "Notes",
    description: "Write notes and make them look cool with easy buttons.",
    action: "Open notes",
    icon: NotebookPen,
    className:
      "border-grape/40 bg-grape-soft text-ink shadow-[0_6px_0_#CDBDF7]",
    iconClassName: "bg-grape text-white",
    mutedClassName: "text-ink/75",
  },
] as const;

export default async function HomePage() {
  const { profile } = await requireProfile();
  const firstName = profile.name.trim().split(/\s+/)[0] || profile.name;

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="eyebrow bg-white">
          Hi, {firstName}!{" "}
          <span aria-hidden="true" className="inline-block">
            👋
          </span>
        </p>
        <h1 className="mt-4 text-[2.5rem] font-bold leading-[1.02] text-ink sm:text-[3.4rem]">
          What do you want to <span className="text-sky">do today?</span>
        </h1>
        <p className="mt-3 text-base font-medium text-muted sm:text-lg">
          Pick a tool below to get started.
        </p>
      </header>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          return (
            <Link
              key={tool.href}
              href={tool.href}
              className={`group relative flex min-h-[300px] flex-col overflow-hidden rounded-[32px] border-2 p-6 transition duration-200 hover:-translate-y-1.5 focus-visible:ring-4 focus-visible:ring-sun sm:min-h-[340px] xl:min-h-[370px] ${tool.className}`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-white/30"
              />
              <div className="relative flex items-start justify-between gap-3">
                <span
                  className={`grid size-16 place-items-center rounded-3xl sm:size-20 ${tool.iconClassName}`}
                >
                  <Icon className="size-8 sm:size-10" aria-hidden="true" />
                </span>
                <span className="grid size-11 place-items-center rounded-full bg-white/75 text-ink transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="size-5" strokeWidth={2.8} aria-hidden="true" />
                </span>
              </div>

              <h2 className="relative mt-8 text-3xl font-bold leading-none text-current sm:text-4xl">
                {tool.title}
              </h2>
              <p
                className={`relative mt-3 max-w-[16rem] text-base font-semibold leading-relaxed ${tool.mutedClassName}`}
              >
                {tool.description}
              </p>

              <span className="relative mt-auto inline-flex items-center gap-2 pt-6 text-base font-extrabold text-current">
                {tool.action}
                <ArrowRight
                  className="size-5 transition group-hover:translate-x-1"
                  strokeWidth={2.8}
                  aria-hidden="true"
                />
              </span>
            </Link>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-[24px] border-2 border-line bg-white px-5 py-4 sm:flex-row">
        <p className="text-center text-base font-bold text-muted sm:text-left">
          Looking for your classes or private chats?
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Link href="/classrooms" className="btn-outline px-4 py-2.5 text-xs">
            <Users className="size-4" aria-hidden="true" />
            My classes
          </Link>
          <Link href="/messages" className="btn-outline px-4 py-2.5 text-xs">
            <MessageCircle className="size-4" aria-hidden="true" />
            My messages
          </Link>
        </div>
      </div>
    </div>
  );
}
