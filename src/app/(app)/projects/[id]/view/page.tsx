import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Blocks,
  Globe,
  Pencil,
  Sparkles,
} from "lucide-react";

import { Avatar } from "@/components/avatar";
import { ProjectShowcase } from "@/components/projects/project-showcase";
import { ProjectSocialPanel } from "@/components/projects/project-social-panel";
import { requireProfile } from "@/lib/auth";
import { getProjectDetail, getProjectSocial } from "@/lib/data";
import { formatMonthYear } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Project",
};

type ProjectViewPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProjectViewPage({ params }: ProjectViewPageProps) {
  const { supabase, userId } = await requireProfile();
  const { id } = await params;
  const detail = await getProjectDetail(supabase, id, userId);

  if (!detail) {
    notFound();
  }

  const { project, owner, agents, isOwner } = detail;
  if (!project.published && !isOwner) {
    notFound();
  }

  const social = await getProjectSocial(supabase, project.id, userId);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={isOwner ? "/projects" : `/profile/${owner.username}`}
          className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {isOwner ? "All my projects" : `Back to ${owner.name}'s profile`}
        </Link>

        {isOwner && (
          <Link href={`/projects/${project.id}`} className="btn-primary px-4 py-2.5">
            <Pencil className="size-4" aria-hidden="true" />
            Edit project
          </Link>
        )}
      </div>

      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="eyebrow bg-clay-soft">
            <Blocks className="size-3.5" aria-hidden="true" />
            Agent project
          </span>
          {project.published ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#1E9B72] bg-mint px-3 py-1 text-xs font-extrabold text-white">
              <Globe className="size-3.5" aria-hidden="true" />
              Published
              {project.published_at ? ` · ${formatMonthYear(project.published_at)}` : ""}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-sun-soft px-3 py-1 text-xs font-extrabold text-ink">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Draft preview
            </span>
          )}
        </div>

        <h1 className="mt-4 break-words text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3.2rem]">
          {project.title}
        </h1>

        {project.description && (
          <p className="mt-3 max-w-3xl whitespace-pre-wrap text-base font-medium leading-relaxed text-muted sm:text-lg">
            {project.description}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link
            href={`/profile/${owner.username}`}
            className="inline-flex items-center gap-2.5 rounded-full border-2 border-line bg-white py-1 pl-1 pr-3.5 text-sm font-extrabold text-ink transition hover:border-ink focus-visible:ring-4 focus-visible:ring-sun"
          >
            <Avatar
              profile={{
                username: owner.username,
                name: owner.name,
                avatar_url: owner.avatar_url,
              }}
              size="sm"
            />
            <span>
              by {owner.name}{" "}
              <span className="font-bold text-muted">@{owner.username}</span>
            </span>
          </Link>
          <span className="text-sm font-bold text-muted">
            {agents.length} {agents.length === 1 ? "agent" : "agents"} working in
            the office
          </span>
        </div>
      </header>

      {isOwner && !project.published && (
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line-strong bg-sun-soft/60 px-4 py-3.5 text-sm font-bold leading-snug text-ink sm:flex-row sm:items-center sm:justify-between">
          <p>
            This is a draft preview — only you can see it. Open the editor and
            press <span className="font-extrabold">Publish</span> to share it on
            your profile.
          </p>
          <Link href={`/projects/${project.id}`} className="btn-primary shrink-0 px-4 py-2.5 text-xs">
            Open editor
          </Link>
        </div>
      )}

      {project.published && (
        <ProjectSocialPanel
          projectId={project.id}
          published={project.published}
          isOwner={isOwner}
          viewerId={userId}
          initial={social}
        />
      )}

      <div className="mt-6">
        <ProjectShowcase
          agents={agents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            mascot: agent.mascot,
            scripts: agent.scripts,
            triggerSpecs: agent.trigger_specs,
          }))}
        />
      </div>
    </div>
  );
}
