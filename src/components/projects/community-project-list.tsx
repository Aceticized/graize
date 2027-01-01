import Link from "next/link";
import { ArrowUpRight, Blocks, Globe } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { AgentMascot } from "@/components/projects/agent-mascot";
import { MASCOTS } from "@/lib/projects/blocks";
import type { CommunityProjectSummary } from "@/lib/types";

type CommunityProjectListProps = {
  projects: CommunityProjectSummary[];
};

export function CommunityProjectList({ projects }: CommunityProjectListProps) {
  if (projects.length === 0) return null;

  return (
    <section aria-labelledby="community-projects-heading" className="mt-10">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow bg-mint-soft">
            <Globe className="size-3.5" aria-hidden="true" />
            Published by others
          </p>
          <h2
            id="community-projects-heading"
            className="mt-3 text-2xl font-bold leading-tight text-ink sm:text-3xl"
          >
            Explore other creators&apos; projects
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm font-medium leading-relaxed text-muted sm:text-base">
            Take a look at published agent teams from other Graize creators. Like
            or comment on them, star favorites privately, or remix one into your
            own studio.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((project) => {
          const mascots = project.mascots.slice(0, 3);
          return (
            <Link
              key={project.id}
              href={`/projects/${project.id}/view`}
              className="group flex flex-col rounded-[24px] border-2 border-line bg-white p-4 shadow-[0_4px_0_var(--color-line)] transition duration-200 hover:-translate-y-1 hover:border-ink focus-visible:ring-4 focus-visible:ring-sun sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex -space-x-2">
                  {mascots.length > 0 ? (
                    mascots.map((mascotId, index) => (
                      <span
                        key={`${mascotId}-${index}`}
                        className="grid size-12 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.15)]"
                        style={{ backgroundColor: MASCOTS[mascotId].softColor }}
                      >
                        <AgentMascot mascot={mascotId} />
                      </span>
                    ))
                  ) : (
                    <span className="grid size-12 place-items-center rounded-full bg-sun-soft text-ink">
                      <Blocks className="size-5" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span className="rounded-full border-2 border-line bg-paper px-2.5 py-0.5 text-[10px] font-extrabold text-muted">
                  {project.agentCount} {project.agentCount === 1 ? "agent" : "agents"}
                </span>
              </div>

              <h3 className="mt-3 line-clamp-2 text-xl font-bold leading-tight text-ink">
                {project.title}
              </h3>
              <p className="mt-1.5 line-clamp-2 flex-1 text-sm font-medium leading-relaxed text-muted">
                {project.description || "A real DeepSeek AI helper team."}
              </p>

              <div className="mt-4 flex items-center gap-2 border-t-2 border-line pt-3">
                <Avatar
                  profile={{
                    username: project.owner.username,
                    name: project.owner.name,
                    avatar_url: project.owner.avatar_url,
                  }}
                  size="xs"
                />
                <span className="min-w-0 truncate text-xs font-extrabold text-muted">
                  by {project.owner.name}
                </span>
                <span className="ml-auto grid size-8 shrink-0 place-items-center rounded-full bg-sun-soft text-ink transition group-hover:bg-acid">
                  <ArrowUpRight className="size-4" strokeWidth={2.8} aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
