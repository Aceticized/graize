import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Logo } from "@/components/logo";
import { Mascot } from "@/components/mascot";

export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-16 size-80 rounded-full bg-sun-soft blur-2xl"
      />
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
      </header>
      <main className="relative z-10 flex flex-1 items-center justify-center px-5 pb-20 sm:px-8">
        <div className="w-full max-w-xl text-center">
          <div className="mx-auto w-40">
            <Mascot />
          </div>
          <p className="eyebrow mt-5 bg-sky-soft">Oops! 404</p>
          <h1 className="mt-4 text-4xl font-bold leading-[1.02] text-ink sm:text-6xl">
            This page took a <span className="text-clay">wrong turn!</span>
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base font-medium leading-relaxed text-muted sm:text-lg">
            We looked everywhere, but we couldn&apos;t find what you were
            looking for. Let&apos;s get you back to somewhere helpful.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/" className="btn-primary">
              Back to home
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link href="/login" className="btn-outline">
              Log in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
