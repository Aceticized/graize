import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getAiKeyStatus } from "@/lib/ai-settings";
import { requireProfile } from "@/lib/auth";
import { getCurioKeyStatus } from "@/lib/curio-search";
import {
  getOwnProjectSummaries,
  getProjectDetail,
  getRecentProjectRuns,
} from "@/lib/data";

export const metadata: Metadata = {
  title: "Project studio",
};

type ProjectEditorPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProjectEditorPage({ params }: ProjectEditorPageProps) {
  const { supabase, userId } = await requireProfile();
  const { id } = await params;

  const detail = await getProjectDetail(supabase, id, userId);
  if (!detail) {
    notFound();
  }
  if (!detail.isOwner) {
    redirect(`/projects/${id}/view`);
  }

  const [aiStatus, curioStatus, initialRuns, projects] = await Promise.all([
    getAiKeyStatus(supabase, userId),
    getCurioKeyStatus(supabase, userId),
    getRecentProjectRuns(supabase, id, userId, 6),
    getOwnProjectSummaries(supabase, userId),
  ]);

  return (
    <ProjectWorkspace
      project={{
        id: detail.project.id,
        title: detail.project.title,
        description: detail.project.description,
        published: detail.project.published,
        publishedAt: detail.project.published_at,
        agents: detail.agents.map((agent) => ({
          id: agent.id,
          name: agent.name,
          mascot: agent.mascot,
          scripts: agent.scripts,
          triggerSpecs: agent.trigger_specs,
        })),
      }}
      aiStatus={aiStatus}
      curioStatus={curioStatus}
      otherProjects={projects.map((item) => ({ id: item.id, title: item.title }))}
      initialRuns={initialRuns}
    />
  );
}
