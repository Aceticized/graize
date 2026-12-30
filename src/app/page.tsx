import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Blocks,
  CalendarDays,
  Check,
  Clock,
  MessageCircle,
  NotebookPen,
  Star,
  UserRound,
  Users,
} from "lucide-react";

import { Logo } from "@/components/logo";
import { Mascot } from "@/components/mascot";
import { getAuthContext } from "@/lib/auth";

const TOOLS = [
  {
    title: "Projects",
    eyebrow: "DeepSeek-powered agents",
    description:
      "Type a trigger and an end goal, pick tools, and watch real DeepSeek V4.1 Flash agents work in a tiny office.",
    icon: Blocks,
    className: "border-[#D95738] bg-clay-soft text-ink shadow-[0_6px_0_#D95738]",
    iconClassName: "bg-clay text-white",
    mutedClassName: "text-ink/75",
    chip: "Triggers · Tools · Goal",
  },
  {
    title: "Calendar",
    eyebrow: "Plans & to-dos",
    description:
      "Remember homework, practices, and fun days. Add events and to-dos, then tick them off when you're done.",
    icon: CalendarDays,
    className: "border-[#E0A800] bg-sun-soft text-ink shadow-[0_6px_0_#E0A800]",
    iconClassName: "bg-acid text-ink",
    mutedClassName: "text-ink/75",
    chip: "Month · Week · List",
  },
  {
    title: "Time",
    eyebrow: "Clock, timer, alarms",
    description:
      "Check the time, race a countdown timer for focus time, or set a daily alarm so you never miss a thing.",
    icon: Clock,
    className: "border-[#2B46C7] bg-sky text-white shadow-[0_6px_0_#2B46C7]",
    iconClassName: "bg-sun text-ink",
    mutedClassName: "text-white/85",
    chip: "Clock · Timer · Alarms",
  },
  {
    title: "Notes",
    eyebrow: "My notebook",
    description:
      "Write stories, lists, and study notes. Tap the buttons to make words bold, add lists, and more!",
    icon: NotebookPen,
    className: "border-grape/40 bg-grape-soft text-ink shadow-[0_6px_0_#CDBDF7]",
    iconClassName: "bg-grape text-white",
    mutedClassName: "text-ink/75",
    chip: "Write · Preview",
  },
] as const;

const SCHOOL_STUFF = [
  {
    icon: Users,
    title: "My classes",
    copy: "Join with a secret code",
    className: "bg-sky-soft text-sky",
  },
  {
    icon: MessageCircle,
    title: "Private chats",
    copy: "Just between two friends",
    className: "bg-mint-soft text-mint",
  },
  {
    icon: UserRound,
    title: "My profile",
    copy: "Your photo and about-me",
    className: "bg-sun-soft text-ink",
  },
] as const;

export default async function LandingPage() {
  const { userId } = await getAuthContext();
  if (userId) redirect("/home");

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8 lg:px-10">
        <Logo />
        <nav
          aria-label="Landing page sections"
          className="hidden items-center gap-7 text-sm font-extrabold text-muted lg:flex"
        >
          <a className="transition hover:text-ink" href="#tools">
            Tools
          </a>
          <a className="transition hover:text-ink" href="#school">
            School stuff
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn-quiet px-3 sm:px-4">
            Log in
          </Link>
          <Link href="/signup" className="btn-primary px-4 py-2.5 sm:px-5 sm:py-3">
            Join Graize
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main>
        {/* Hero: tools first */}
        <section className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-5 pb-20 pt-8 sm:px-8 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 lg:px-10 lg:pb-24 lg:pt-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-28 top-8 size-[360px] rounded-full bg-sun-soft blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 bottom-0 size-[300px] rounded-full bg-mint-soft blur-2xl"
          />

          <div className="relative z-10">
            <div className="animate-rise inline-flex items-center gap-2 rounded-full border-2 border-line bg-white px-4 py-2 text-sm font-extrabold text-ink shadow-[0_3px_0_var(--color-line)]">
              <Star className="size-4 fill-acid text-ink" aria-hidden="true" />
              School helpers that feel like play
            </div>

            <h1 className="animate-rise animate-rise-1 mt-6 text-[clamp(3rem,8vw,5.2rem)] font-bold leading-[0.98] text-ink">
              Your school day,{" "}
              <span className="text-sky">sorted!</span>
            </h1>

            <p className="animate-rise animate-rise-2 mt-6 max-w-xl text-lg font-medium leading-relaxed text-muted">
              Describe when your agent should start and what “done” looks like —
              DeepSeek V4.1 Flash handles the thinking and uses your Calendar,
              Notes, Clock, and Messages. Plus, keep track of plans, focus with a
              timer, and stay close to your classes and friends.
            </p>

            <div className="animate-rise animate-rise-3 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="btn-primary px-7 py-4 text-base">
                Create my account
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link href="/login" className="btn-outline px-7 py-4 text-base">
                I have an account
              </Link>
            </div>

            <div className="animate-rise animate-rise-3 mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-sm font-extrabold text-ink">
              {["Real AI agents", "Calendar", "Timer", "Notes"].map((item) => (
                <span key={item} className="inline-flex items-center gap-2">
                  <span className="grid size-5 place-items-center rounded-full bg-mint text-white">
                    <Check className="size-3" strokeWidth={3.5} aria-hidden="true" />
                  </span>
                  {item}
                </span>
              ))}
            </div>
          </div>

          {/* Tools preview */}
          <div
            aria-hidden="true"
            className="relative z-10 mx-auto h-[540px] w-full max-w-[560px] sm:h-[580px]"
          >
            <div className="dot-grid-ink absolute inset-x-2 bottom-4 top-10 rounded-[40px]" />
            <div className="absolute left-1/2 top-1/2 size-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-sun-soft sm:size-[420px]" />

            <div className="absolute left-[45%] top-0 z-30 w-32 -translate-x-1/2 animate-float sm:w-36">
              <Mascot />
            </div>
            <div className="absolute left-[58%] top-2 z-30 rotate-3 rounded-2xl rounded-bl-md border-2 border-line bg-white px-3.5 py-2 text-xs font-extrabold text-ink shadow-[0_3px_0_var(--color-line)] sm:left-[61%]">
              Hi! I&apos;m Pip!
            </div>

            {/* Calendar card */}
            <div className="absolute right-0 top-28 w-[84%] rotate-[1.5deg] rounded-[28px] border-2 border-line bg-white p-4 shadow-[0_6px_0_var(--color-line)] sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-2xl bg-acid text-ink">
                  <CalendarDays className="size-5" />
                </span>
                <p className="font-display text-lg font-bold text-ink">
                  My Calendar
                </p>
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex items-center gap-3 rounded-2xl bg-sun-soft p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-xs font-extrabold text-ink">
                    FRI
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-ink">
                      Spelling test
                    </p>
                    <p className="text-xs font-bold text-muted">9:00 AM</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-sky-soft p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-xs font-extrabold text-ink">
                    MON
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-ink">
                      Soccer practice
                    </p>
                    <p className="text-xs font-bold text-muted">4:00 PM</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Timer card */}
            <div className="absolute bottom-2 left-0 z-20 w-[48%] -rotate-2 rounded-[28px] border-2 border-[#2B46C7] bg-sky p-4 text-white shadow-[0_6px_0_#2B46C7] sm:p-5">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-sun text-ink">
                  <Clock className="size-4" />
                </span>
                <p className="text-xs font-extrabold text-white/85">Focus timer</p>
              </div>
              <p className="mt-3 text-center font-mono text-[2.4rem] font-bold leading-none tracking-tight sm:text-5xl">
                25:00
              </p>
              <span className="mt-4 flex items-center justify-center rounded-2xl bg-sun px-3 py-2 text-xs font-extrabold text-ink">
                Start
              </span>
            </div>

            {/* Notes card */}
            <div className="absolute bottom-0 right-0 z-20 w-[48%] rotate-2 rounded-[28px] border-2 border-line bg-white p-4 shadow-[0_6px_0_var(--color-line)] sm:p-5">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-grape text-white">
                  <NotebookPen className="size-4" />
                </span>
                <p className="text-xs font-extrabold text-muted">Science notes</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {["B", "I", "H", "☑"].map((label) => (
                  <span
                    key={label}
                    className="grid size-7 place-items-center rounded-lg border-2 border-line bg-paper text-xs font-extrabold text-ink"
                  >
                    {label}
                  </span>
                ))}
              </div>
              <p className="mt-3 rounded-xl bg-grape-soft px-2.5 py-2 text-xs font-extrabold leading-snug text-ink">
                The water cycle ☁️
              </p>
            </div>
          </div>
        </section>

        {/* Four happy helpers — the main event */}
        <section
          id="tools"
          className="border-y-2 border-line bg-white/60 py-20 sm:py-24"
        >
          <div className="mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-10">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow bg-sun-soft">Four happy helpers</p>
              <h2 className="mt-4 text-4xl font-bold leading-tight text-ink sm:text-5xl">
                Everything you need for a{" "}
                <span className="text-sky">great school day.</span>
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-base font-medium leading-relaxed text-muted sm:text-lg">
                Build a team of real AI agents with a trigger, a goal, and tools,
                then use three friendly helpers that are easy to use — no
                confusing menus.
              </p>
            </div>

            <div className="mt-12 grid gap-5 lg:grid-cols-2 xl:grid-cols-4">
              {TOOLS.map((tool) => {
                const Icon = tool.icon;
                return (
                  <article
                    key={tool.title}
                    className={`flex min-h-[330px] flex-col rounded-[30px] border-2 p-6 ${tool.className}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={`grid size-16 shrink-0 place-items-center rounded-3xl ${tool.iconClassName}`}
                      >
                        <Icon className="size-8" aria-hidden="true" />
                      </span>
                      <span className="rounded-full border-2 border-white/60 bg-white/70 px-3 py-1.5 text-right text-xs font-extrabold text-ink">
                        {tool.eyebrow}
                      </span>
                    </div>
                    <h3 className="mt-6 text-4xl font-bold leading-none text-current">
                      {tool.title}
                    </h3>
                    <p
                      className={`mt-3 text-base font-medium leading-relaxed ${tool.mutedClassName}`}
                    >
                      {tool.description}
                    </p>
                    <div className="mt-auto pt-6">
                      <span className="inline-flex rounded-full border-2 border-white/70 bg-white/70 px-3.5 py-1.5 text-xs font-extrabold text-ink">
                        {tool.chip}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* One compact panel for the rest of school */}
        <section id="school" className="py-16 sm:py-20">
          <div className="mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-10">
            <div className="rounded-[30px] border-2 border-line bg-white p-6 shadow-[0_5px_0_var(--color-line)] sm:p-8">
              <div className="text-center sm:text-left">
                <p className="eyebrow bg-mint-soft">And for school…</p>
                <h2 className="mt-3 text-3xl font-bold leading-tight text-ink sm:text-4xl">
                  Your classes and friends live here too.
                </h2>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {SCHOOL_STUFF.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex items-center gap-3.5 rounded-2xl bg-paper/70 p-4"
                    >
                      <span
                        className={`grid size-11 shrink-0 place-items-center rounded-2xl ${item.className}`}
                      >
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-base font-extrabold text-ink">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-muted">
                          {item.copy}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-line-strong bg-sun-soft/60 px-4 py-3 text-center sm:flex-row sm:justify-center sm:text-left">
                <Blocks className="size-5 shrink-0 text-clay" aria-hidden="true" />
                <p className="text-sm font-bold text-ink">
                  Your agents can use these same tools! Enable Calendar, Notes,
                  Clock, and Messages, then press Run or let a trigger wake them
                  up — they report back in your project group chat.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8 lg:px-10 lg:pb-24">
          <div className="relative overflow-hidden rounded-[36px] border-2 border-[#2B46C7] bg-sky px-6 py-12 text-white shadow-[0_7px_0_#2B46C7] sm:px-12 sm:py-16 lg:px-16">
            <div
              aria-hidden="true"
              className="dot-grid pointer-events-none absolute inset-0 opacity-60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-16 size-64 rounded-full bg-sun"
            />

            <div className="relative z-10 flex flex-col items-center gap-8 lg:flex-row lg:justify-between">
              <div className="max-w-2xl text-center lg:text-left">
                <p className="inline-flex rounded-full bg-white/20 px-3.5 py-1.5 text-xs font-extrabold text-white">
                  Ready when you are!
                </p>
                <h2 className="mt-4 text-4xl font-bold leading-[1.02] text-white sm:text-5xl">
                  Let&apos;s make school more{" "}
                  <span className="text-sun">fun!</span>
                </h2>
                <p className="mx-auto mt-5 max-w-lg text-base font-medium leading-relaxed text-white/85 sm:text-lg lg:mx-0">
                  Make your account and open your first tool in less than a
                  minute.
                </p>
                <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
                  <Link href="/signup" className="btn-acid px-7 py-4 text-base">
                    Create my account
                    <ArrowRight className="size-5" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/60 bg-white/10 px-7 py-4 text-base font-extrabold text-white transition hover:bg-white/20 focus-visible:ring-4 focus-visible:ring-sun"
                  >
                    Log in
                  </Link>
                </div>
              </div>

              <div className="w-44 shrink-0 animate-float sm:w-56" aria-hidden="true">
                <Mascot mood="cheer" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t-2 border-line bg-white/50">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-4 px-5 py-7 sm:flex-row sm:px-8 lg:px-10">
          <Logo />
          <p className="text-center text-sm font-bold text-muted">
            Made for curious kids, kind classmates, and happy classrooms.
          </p>
          <p className="text-sm font-bold text-muted">
            © {new Date().getFullYear()} Graize
          </p>
        </div>
      </footer>
    </div>
  );
}
