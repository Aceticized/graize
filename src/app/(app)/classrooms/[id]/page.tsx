import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Crown, Hash, Users } from "lucide-react";

import { ClassroomActions } from "@/components/classrooms/classroom-actions";
import { CopyCodeButton } from "@/components/classrooms/copy-code-button";
import { MembersList } from "@/components/classrooms/members-list";
import { requireProfile } from "@/lib/auth";
import { getClassroomDetail } from "@/lib/data";
import {
  classroomInitials,
  classroomPalette,
  cn,
} from "@/lib/utils";

export const metadata: Metadata = {
  title: "Class",
};

type ClassroomPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ClassroomPage({ params }: ClassroomPageProps) {
  const { supabase, userId } = await requireProfile();
  const { id } = await params;
  const detail = await getClassroomDetail(supabase, id, userId);

  if (!detail) {
    notFound();
  }

  const { classroom, role, members } = detail;
  const isOwner = role === "owner";
  const classmates = members.filter((member) => member.userId !== userId);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <Link
            href="/classrooms"
            className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All my classes
          </Link>

          <div className="mt-3 flex items-start gap-3 sm:mt-4 sm:items-center sm:gap-4">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-14 shrink-0 place-items-center rounded-2xl text-base font-extrabold sm:size-16 sm:text-lg",
                classroomPalette(classroom.id),
              )}
            >
              {classroomInitials(classroom.name)}
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-[1.65rem] font-bold leading-tight text-ink sm:text-[2.2rem]">
                {classroom.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-extrabold text-muted sm:text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1">
                  <Users className="size-4" aria-hidden="true" />
                  {members.length} {members.length === 1 ? "friend" : "friends"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-mono tracking-[0.12em]">
                  <Hash className="size-4" aria-hidden="true" />
                  {classroom.code}
                </span>
                <CopyCodeButton code={classroom.code} label="Copy code" />
                <span className="inline-flex items-center gap-1 rounded-full bg-acid px-2.5 py-1 text-ink">
                  {isOwner && <Crown className="size-3.5" aria-hidden="true" />}
                  {isOwner ? "You made this class" : "Member"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="shrink-0 pt-7 sm:pt-9">
          <ClassroomActions
            classroomId={classroom.id}
            classroomName={classroom.name}
            role={role}
          />
        </div>
      </div>

      <section className="card mt-5 p-4 sm:p-6" aria-labelledby="people-heading">
        <div className="flex items-start justify-between gap-3 px-1 sm:px-2">
          <div>
            <p className="eyebrow bg-mint-soft">Classmates</p>
            <h2
              id="people-heading"
              className="mt-3 text-2xl font-bold leading-tight text-ink"
            >
              Friends in this class
            </h2>
          </div>
          <span className="shrink-0 rounded-full border-2 border-line bg-paper px-3 py-1 text-sm font-extrabold text-muted">
            {members.length}
          </span>
        </div>
        <p className="mt-2.5 px-1 text-base font-medium leading-relaxed text-muted sm:px-2">
          Pick a friend and tap <span className="font-extrabold text-ink">Chat</span>{" "}
          to start a private chat. Only the two of you can see it!
        </p>

        <MembersList
          members={members}
          currentUserId={userId}
          showMessage
          className="mt-4"
        />

        {classmates.length === 0 && (
          <div className="mt-4 flex flex-col gap-4 rounded-3xl border-2 border-dashed border-line-strong bg-sun-soft/60 p-5 text-center sm:flex-row sm:items-center sm:text-left">
            <span className="mx-auto grid size-14 shrink-0 place-items-center rounded-2xl bg-acid text-ink sm:mx-0">
              <Users className="size-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold leading-relaxed text-muted">
              <span className="block text-lg font-bold text-ink">
                It&apos;s just you in here for now!
              </span>
              Share the class code{" "}
              <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-base font-bold tracking-[0.12em] text-ink">
                {classroom.code}
              </span>{" "}
              with your friends so they can join and chat with you.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
