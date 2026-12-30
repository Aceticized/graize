import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";

import { Mascot } from "@/components/mascot";

export default function AppNotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-12 text-center sm:py-20">
      <div className="w-40">
        <Mascot />
      </div>
      <p className="eyebrow mt-5 bg-sky-soft">Oops! 404</p>
      <h1 className="mt-4 text-4xl font-bold leading-[1.02] text-ink sm:text-5xl">
        We can&apos;t find <span className="text-clay">that page!</span>
      </h1>
      <p className="mt-4 max-w-md text-base font-medium leading-relaxed text-muted sm:text-lg">
        It may have moved, or you might not be part of that class yet.
        Let&apos;s get you back to somewhere fun.
      </p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <Link href="/home" className="btn-primary">
          Go to my home
          <ArrowRight className="size-5" aria-hidden="true" />
        </Link>
        <Link href="/classrooms" className="btn-outline">
          <Users className="size-5" aria-hidden="true" />
          My classes
        </Link>
      </div>
    </div>
  );
}
