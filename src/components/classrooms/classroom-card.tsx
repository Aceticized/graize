import Link from "next/link";
import { ArrowUpRight, Crown, Hash, Users } from "lucide-react";

import type { ClassroomSummary } from "@/lib/types";
import {
  classroomInitials,
  classroomPalette,
  cn,
} from "@/lib/utils";

type ClassroomCardProps = {
  classroom: ClassroomSummary;
  className?: string;
};

export function ClassroomCard({ classroom, className }: ClassroomCardProps) {
  const palette = classroomPalette(classroom.id);
  const isOwner = classroom.role === "owner";

  return (
    <Link
      href={`/classrooms/${classroom.id}`}
      className={cn(
        "group flex flex-col rounded-[26px] border-2 border-line bg-white p-5 shadow-[0_5px_0_var(--color-line)] transition duration-200 hover:-translate-y-1 hover:border-ink focus-visible:ring-4 focus-visible:ring-sun",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-14 place-items-center rounded-2xl text-base font-extrabold",
            palette,
          )}
        >
          {classroomInitials(classroom.name)}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-[11px] font-extrabold",
            isOwner
              ? "border-ink/10 bg-acid text-ink"
              : "border-line bg-paper text-muted",
          )}
        >
          {isOwner && <Crown className="size-3.5" aria-hidden="true" />}
          {isOwner ? "You made it" : "Member"}
        </span>
      </div>

      <h3 className="mt-4 line-clamp-2 text-xl font-bold leading-tight text-ink">
        {classroom.name}
      </h3>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-bold text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Users className="size-4" aria-hidden="true" />
          {classroom.memberCount}{" "}
          {classroom.memberCount === 1 ? "friend" : "friends"}
        </span>
        <span className="inline-flex items-center gap-1 font-mono tracking-[0.12em]">
          <Hash className="size-4" aria-hidden="true" />
          {classroom.code}
        </span>
      </div>

      <div className="mt-5 flex items-center justify-between border-t-2 border-line pt-4 text-sm font-extrabold text-ink">
        Open class
        <span className="grid size-9 place-items-center rounded-full bg-sun-soft text-ink transition group-hover:bg-acid">
          <ArrowUpRight className="size-4" strokeWidth={2.6} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
