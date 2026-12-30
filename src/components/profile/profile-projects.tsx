import Link from "next/link";
import { ArrowUpRight, Blocks, Globe, Plus } from "lucide-react";

import { AgentMascot } from "@/components/projects/agent-mascot";
import { MASCOTS } from "@/lib/projects/blocks";
import type { ProjectSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

type ProfileProjectsProps = {
  projects: ProjectSummary[];
  isOwn: boolean;
  username: string;
  className?: string;
};

function ProjectMiniCard({
  project,
  href,
  isOwn,
}: {
  project: ProjectSummary;
  href: string;
  isOwn: boolean;
}) {
  const mascots = project.mascots.slice(0, 3);
  return (
    <Link
      href={href}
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
        {isOwn ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[10px] font-extrabold",
              project.published
                ? "border-[#1E9B72] bg-mint text-white"
                : "border-line bg-white text-muted",
            )}
          >
            {project.published && <Globe className="size-3" aria-hidden="true" />}
            {project.published ? "Published" : "Draft"}
          </span>
        ) : (
          <span className="rounded-full border-2 border-line bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-muted">
            {project.agentCount} {project.agentCount === 1 ? "agent" : "agents"}
          </span>
        )}
      </div>

      <h3 className="mt-3 line-clamp-2 text-lg font-bold leading-tight text-ink">
        {project.title}
      </h3>
      <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-relaxed text-muted">
        {project.description || "A real DeepSeek AI helper team."}
      </p>

      <div className="mt-3 flex items-center justify-between border-t-2 border-line pt-3 text-xs font-extrabold text-ink">
        {isOwn ? (project.published ? "Published · Open studio" : "Draft · Open studio") : "Take a look"}
        <span className="grid size-8 place-items-center rounded-full bg-white text-ink transition group-hover:bg-acid">
          <ArrowUpRight className="size-4" strokeWidth={2.8} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function ProfileProjects({
  projects,
  isOwn,
  username,
  className,
}: ProfileProjectsProps) {
  const heading = isOwn ? "My projects" : "Published projects";
  const publishedCount = projects.filter((project) => project.published).length;
  const visible = isOwn ? projects : projects.filter((project) => project.published);

  return (
    <section
      aria-labelledby="profile-projects-heading"
      className={cn(
        "rounded-[28px] border-2 border-line bg-white p-5 shadow-[0_5px_0_var(--color-line)] sm:p-7",
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow bg-clay-soft">
            <Blocks className="size-3.5" aria-hidden="true" />
            DeepSeek AI agents
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <h2
              id="profile-projects-heading"
              className="text-2xl font-bold leading-tight text-ink sm:text-3xl"
            >
              {heading}
            </h2>
            <span className="rounded-full border-2 border-line bg-paper px-3 py-1 text-xs font-extrabold text-muted">
              {isOwn
                ? `${projects.length} ${projects.length === 1 ? "project" : "projects"} · ${publishedCount} published`
                : `${visible.length} shared`}
            </span>
          </div>
          <p className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-muted sm:text-base">
            {isOwn
              ? "These are the real AI agent teams you've built. Publish one to share its triggers, tools, and goals on your profile."
              : `${username} hasn't shared any projects yet. When they publish one, it will show up here.`}
          </p>
        </div>

        {isOwn && (
          <Link href="/projects" className="btn-outline shrink-0 px-4 py-2.5 text-xs">
            {projects.length === 0 ? (
              <>
                <Plus className="size-4" strokeWidth={2.8} aria-hidden="true" />
                Make a project
              </>
            ) : (
              <>
                Manage projects
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </>
            )}
          </Link>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-4 rounded-[22px] border-2 border-dashed border-line-strong bg-sun-soft/60 p-5 text-center sm:flex-row sm:p-6 sm:text-left">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-clay shadow-[0_3px_0_var(--color-line)]">
            <Blocks className="size-7" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-tight text-ink">
              {isOwn ? "No projects yet — your office is waiting!" : "No published projects yet."}
            </p>
            <p className="mt-1 text-sm font-medium leading-relaxed text-muted">
              {isOwn
                ? "Make a project to build a team of DeepSeek AI helpers who live in a tiny office, react to triggers, and use your school tools."
                : `${username} is still building. Check back soon to meet their agents!`}
            </p>
          </div>
          {isOwn && (
            <Link href="/projects#new-project" className="btn-primary shrink-0 px-4 py-2.5 text-xs">
              <Plus className="size-4" strokeWidth={2.8} aria-hidden="true" />
              Start a project
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {visible.map((project) => (
            <ProjectMiniCard
              key={project.id}
              project={project}
              isOwn={isOwn}
              href={isOwn ? `/projects/${project.id}` : `/projects/${project.id}/view`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
