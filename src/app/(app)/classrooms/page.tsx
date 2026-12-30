import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";

import { ClassroomCard } from "@/components/classrooms/classroom-card";
import { ClassroomAddPanel } from "@/components/classrooms/classroom-forms";
import { requireProfile } from "@/lib/auth";
import { getClassroomSummaries } from "@/lib/data";

export const metadata: Metadata = {
  title: "Classes",
};

export default async function ClassroomsPage() {
  const { supabase, userId } = await requireProfile();
  const classrooms = await getClassroomSummaries(supabase, userId);

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="eyebrow bg-sky-soft">My classes</p>
        <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
          My <span className="text-sky">Classes!</span>
        </h1>
        <p className="mt-3 max-w-xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Pick a class to open it, or add another one with a code.
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
        <section aria-labelledby="classroom-list-heading">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="classroom-list-heading"
              className="text-2xl font-bold text-ink"
            >
              Classes I&apos;m in
            </h2>
            <span className="rounded-full border-2 border-line bg-white px-3 py-1 text-sm font-extrabold text-muted">
              {classrooms.length} {classrooms.length === 1 ? "class" : "classes"}
            </span>
          </div>

          {classrooms.length === 0 ? (
            <div className="mt-4 rounded-[28px] border-2 border-dashed border-line-strong bg-white p-6 text-center sm:p-10">
              <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-sun-soft text-ink">
                <Users className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-2xl font-bold leading-tight text-ink sm:text-3xl">
                Your first class is waiting!
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-base font-medium leading-relaxed text-muted">
                Use the box beside this one to join with a class code or make
                your own class.
              </p>
              <Link href="#add-class" className="btn-primary mt-6">
                <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
                Add a class
              </Link>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {classrooms.map((classroom) => (
                <ClassroomCard key={classroom.id} classroom={classroom} />
              ))}
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          <ClassroomAddPanel />
        </aside>
      </div>
    </div>
  );
}
