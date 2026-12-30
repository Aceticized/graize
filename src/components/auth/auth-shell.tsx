import Link from "next/link";
import { ArrowLeft, Check, Sparkles } from "lucide-react";

import { Logo } from "@/components/logo";
import { Mascot } from "@/components/mascot";
import { isLocalBackend } from "@/lib/backend";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

type AuthShellProps = {
  mode: "login" | "signup";
  children: React.ReactNode;
};

const COPY = {
  signup: {
    eyebrow: "New friend?",
    description:
      "Make your account, join your class with a secret code, and start chatting with your classmates.",
  },
  login: {
    eyebrow: "Welcome back!",
    description:
      "Log in to see your friends, catch up on messages, and check your plans for the day.",
  },
} as const;

const PERKS = [
  "A profile page all about you",
  "Private chats with your classmates",
  "A calendar, timer, and easy notes",
];

export function AuthShell({ mode, children }: AuthShellProps) {
  const copy = COPY[mode];
  const localMode = isLocalBackend();

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sky p-10 text-white lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="dot-grid pointer-events-none absolute inset-0 opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-sun"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-16 size-64 rounded-full bg-mint/60 blur-2xl"
        />

        <div className="relative z-10">
          <Logo inverted href="/" />
        </div>

        <div className="relative z-10 max-w-lg py-8">
          <div className="flex items-end gap-3">
            <div className="w-28 shrink-0 sm:w-32">
              <Mascot />
            </div>
            <div className="mb-3 rounded-2xl rounded-bl-md border-2 border-white bg-white px-3.5 py-2.5 text-sm font-extrabold text-ink shadow-[0_3px_0_rgba(43,42,76,0.2)]">
              You belong here! 💛
            </div>
          </div>

          <p className="mt-5 inline-flex rounded-full bg-white/20 px-3.5 py-1.5 text-xs font-extrabold text-white">
            {copy.eyebrow}
          </p>
          <h2 className="mt-3 text-[2.5rem] font-bold leading-[1.02] text-white xl:text-[3rem]">
            {mode === "signup" ? (
              <>
                Learning is better with{" "}
                <span className="text-sun">friends!</span>
              </>
            ) : (
              <>
                Yay, you&apos;re{" "}
                <span className="text-sun">back!</span>
              </>
            )}
          </h2>
          <p className="mt-4 max-w-md text-base font-medium leading-relaxed text-white/85">
            {copy.description}
          </p>

          <ul className="mt-7 space-y-3">
            {PERKS.map((perk) => (
              <li
                key={perk}
                className="flex items-start gap-3 text-sm font-extrabold text-white sm:text-base"
              >
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sun text-ink">
                  <Check className="size-3.5" strokeWidth={3.5} aria-hidden="true" />
                </span>
                {perk}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 max-w-sm rounded-[24px] border-2 border-white/25 bg-white/15 p-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-sun text-ink">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-extrabold">Pip&apos;s little reminder</p>
              <p className="mt-0.5 text-sm font-semibold leading-relaxed text-white/85">
                You don&apos;t have to be perfect. Just try your best!
              </p>
            </div>
          </div>
        </div>
      </aside>

      <main className="relative flex min-h-dvh flex-col">
        <header className="flex items-center justify-between p-5 sm:p-6 lg:hidden">
          <Logo />
          <Link href="/" className="btn-quiet px-3">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Home
          </Link>
        </header>

        <div className="flex flex-1 items-center justify-center px-5 pb-10 pt-4 sm:px-8 lg:px-12 lg:py-12">
          <div className="w-full max-w-[470px]">
            {localMode ? (
              <div className="mb-6 flex items-start gap-2.5 rounded-2xl border-2 border-line bg-white px-4 py-3 text-sm font-semibold leading-relaxed text-muted shadow-[0_3px_0_var(--color-line)]">
                <span
                  aria-hidden="true"
                  className="mt-1 size-2.5 shrink-0 rounded-full bg-mint"
                />
                <span>
                  <span className="font-extrabold text-ink">You&apos;re all set!</span>{" "}
                  Graize is running right on this computer, so your account and
                  work are saved here.
                </span>
              </div>
            ) : !hasSupabaseEnv() ? (
              <div className="mb-6 rounded-2xl border-2 border-clay/30 bg-clay-soft p-4 text-sm font-semibold leading-relaxed text-ink">
                <p className="font-extrabold">Graize needs a little setup</p>
                <p className="mt-1 text-muted">{SUPABASE_SETUP_MESSAGE}</p>
              </div>
            ) : null}
            {children}
          </div>
        </div>

        <footer className="px-5 pb-6 text-center text-sm font-bold text-muted sm:px-8">
          <Link href="/" className="transition hover:text-ink">
            ← Back to the home page
          </Link>
        </footer>
      </main>
    </div>
  );
}
