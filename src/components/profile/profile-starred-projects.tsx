import Link from "next/link";
import { ArrowUpRight, Blocks, LockKeyhole, Star } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { AgentMascot } from "@/components/projects/agent-mascot";
import { MASCOTS } from "@/lib/projects/blocks";
import type { StarredProjectSummary } from "@/lib/types";

type ProfileStarredProjectsProps = {
  projects: StarredProjectSummary[];
  className?: string;
};

export function ProfileStarredProjects({
  projects,
  className,
}: ProfileStarredProjectsProps) {
  return (
    <section
      aria-labelledby="profile-starred-heading"
      className={
        className ??
        "rounded-[28px] border-2 border-line bg-white p-5 shadow-[0_5px_0_var(--color-line)] sm:p-7"
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow bg-sun-soft">
            <LockKeyhole className="size-3.5" aria-hidden="true" />
            Private to you
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <h2
              id="profile-starred-heading"
              className="text-2xl font-bold leading-tight text-ink sm:text-3xl"
            >
              Starred projects
            </h2>
            <span className="rounded-full border-2 border-line bg-paper px-3 py-1 text-xs font-extrabold text-muted">
              {projects.length} starred
            </span>
          </div>
          <p className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-muted sm:text-base">
            Projects you starred from other creators. Only you can see this list —
            nobody else can see what you star.
          </p>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-4 rounded-[22px] border-2 border-dashed border-line-strong bg-sun-soft/60 p-5 text-center sm:flex-row sm:p-6 sm:text-left">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-clay shadow-[0_3px_0_var(--color-line)]">
            <Star className="size-7" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-tight text-ink">
              No starred projects yet.
            </p>
            <p className="mt-1 text-sm font-medium leading-relaxed text-muted">
              Find a published project you love, tap its Star button, and it will
              show up here for you.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {projects.map((project) => {
            const mascots = project.mascots.slice(0, 3);
            return (
              <Link
                key={project.id}
                href={`/projects/${project.id}/view`}
                className="group flex flex-col rounded-[22px] border-2 border-line bg-paper/60 p-4 transition duration-200 hover:-translate-y-1 hover:border-ink hover:bg-white focus-visible:ring-4 focus-visible:ring-sun"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex -space-x-2">
                    {mascots.length > 0 ? (
                      mascots.map((mascotId, index) => (
                        <span
                          key={`${mascotId}-${index}`}
                          className="grid size-11 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.15)]"
                          style={{ backgroundColor: MASCOTS[mascotId].softColor }}
                        >
                          <AgentMascot mascot={mascotId} />
                        </span>
                      ))
                    ) : (
                      <span className="grid size-11 place-items-center rounded-full bg-sun-soft text-ink">
                        <Blocks className="size-5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border-2 border-acid bg-sun-soft px-2.5 py-0.5 text-[10px] font-extrabold text-ink">
                    <Star className="size-3 fill-acid text-ink" aria-hidden="true" />
                    Starred
                  </span>
                </div>

                <h3 className="mt-3 line-clamp-2 text-lg font-bold leading-tight text-ink">
                  {project.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-relaxed text-muted">
                  {project.description || "A real DeepSeek AI helper team."}
                </p>

                <div className="mt-3 flex items-center gap-2 border-t-2 border-line pt-3">
                  <Avatar
                    profile={{
                      username: project.owner.username,
                      name: project.owner.name,
                      avatar_url: project.owner.avatar_url,
                    }}
                    size="xs"
                  />
                  <span className="min-w-0 truncate text-xs font-extrabold text-muted">
                    by {project.owner.name} · @{project.owner.username}
                  </span>
                  <span className="ml-auto grid size-8 shrink-0 place-items-center rounded-full bg-white text-ink transition group-hover:bg-acid">
                    <ArrowUpRight className="size-4" strokeWidth={2.8} aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
