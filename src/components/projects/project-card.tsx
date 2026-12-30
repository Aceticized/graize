import Link from "next/link";
import { ArrowUpRight, Blocks, Globe } from "lucide-react";

import { AgentMascot } from "@/components/projects/agent-mascot";
import { ProjectDeleteButton } from "@/components/projects/project-delete-button";
import { MASCOTS } from "@/lib/projects/blocks";
import type { ProjectSummary } from "@/lib/types";
import { cn, formatInboxTimestamp } from "@/lib/utils";

type ProjectCardProps = {
  project: ProjectSummary;
  className?: string;
};

export function ProjectCard({ project, className }: ProjectCardProps) {
  const previewMascots = project.mascots.slice(0, 4);

  return (
    <article
      className={cn(
        "group flex flex-col rounded-[26px] border-2 border-line bg-white p-4 shadow-[0_5px_0_var(--color-line)] transition duration-200 hover:-translate-y-1 hover:border-ink sm:p-5",
        className,
      )}
    >
      <Link
        href={`/projects/${project.id}`}
        className="flex flex-1 flex-col rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-sun"
      >
        <div className="relative flex h-24 items-end justify-center overflow-hidden rounded-2xl border-2 border-line bg-gradient-to-br from-sky-soft via-paper to-sun-soft px-3">
          <div
            aria-hidden="true"
            className="dot-grid-ink pointer-events-none absolute inset-0 opacity-50"
          />
          {previewMascots.length > 0 ? (
            <div className="relative flex items-end -space-x-2 pb-1">
              {previewMascots.map((mascotId, index) => (
                <span
                  key={`${mascotId}-${index}`}
                  className="grid size-14 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.18)] sm:size-16"
                  style={{
                    backgroundColor: MASCOTS[mascotId].softColor,
                    transform: `rotate(${(index % 2 === 0 ? -1 : 1) * (2 + index)}deg)`,
                  }}
                >
                  <AgentMascot mascot={mascotId} />
                </span>
              ))}
            </div>
          ) : (
            <Blocks className="relative mb-4 size-10 text-sky" aria-hidden="true" />
          )}
          <span
            className={cn(
              "absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border-2 px-2 py-0.5 text-[10px] font-extrabold",
              project.published
                ? "border-[#1E9B72] bg-mint text-white"
                : "border-line bg-white/90 text-muted",
            )}
          >
            {project.published && <Globe className="size-3" aria-hidden="true" />}
            {project.published ? "Published" : "Draft"}
          </span>
        </div>

        <h3 className="mt-3.5 line-clamp-2 text-xl font-bold leading-tight text-ink">
          {project.title}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-relaxed text-muted">
          {project.description || "A real AI agent team. Open it to add a description!"}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2 border-t-2 border-line pt-3 text-xs font-extrabold text-muted">
          <span>
            {project.agentCount} {project.agentCount === 1 ? "agent" : "agents"} · Edited{" "}
            {formatInboxTimestamp(project.updated_at)}
          </span>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sun-soft text-ink transition group-hover:bg-acid">
            <ArrowUpRight className="size-4" strokeWidth={2.8} aria-hidden="true" />
          </span>
        </div>
      </Link>

      <div className="mt-2 flex justify-end">
        <ProjectDeleteButton projectId={project.id} projectTitle={project.title} />
      </div>
    </article>
  );
}
