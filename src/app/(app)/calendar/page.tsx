import type { Metadata } from "next";

import { CalendarWorkspace } from "@/components/calendar/calendar-workspace";
import { requireProfile } from "@/lib/auth";
import { getCalendarItems } from "@/lib/data";

export const metadata: Metadata = {
  title: "Calendar",
};

export default async function CalendarPage() {
  const { supabase, userId } = await requireProfile();
  const items = await getCalendarItems(supabase, userId);

  return (
    <div>
      <header className="mb-7">
        <p className="eyebrow bg-sun-soft">My plans</p>
        <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
          My <span className="text-sky">Calendar!</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Practices, homework, birthdays, and fun days — keep track of it all!
          Tap a day to add something, or switch between Month, Week, and List.
        </p>
      </header>

      <CalendarWorkspace initialItems={items} />
    </div>
  );
}
