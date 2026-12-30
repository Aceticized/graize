import type { Metadata } from "next";

import { TimeWorkspace } from "@/components/time/time-workspace";
import { requireProfile } from "@/lib/auth";
import {
  getAlarms,
  getCountdownTimers,
  getStopwatches,
} from "@/lib/data";

export const metadata: Metadata = {
  title: "Time",
};

export default async function TimePage() {
  const { supabase, userId } = await requireProfile();
  const [alarms, timers, stopwatches] = await Promise.all([
    getAlarms(supabase, userId),
    getCountdownTimers(supabase, userId),
    getStopwatches(supabase, userId),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-7">
        <p className="eyebrow bg-sky-soft">Clock, timer, stopwatch, alarms</p>
        <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
          Time <span className="text-clay">check!</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Check the clock, run a countdown timer, time yourself with a stopwatch,
          or set an alarm so you don&apos;t miss a thing.
        </p>
      </header>

      <TimeWorkspace
        initialAlarms={alarms}
        initialTimers={timers}
        initialStopwatches={stopwatches}
      />
    </div>
  );
}
