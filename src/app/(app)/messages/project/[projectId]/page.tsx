import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Blocks, Lock } from "lucide-react";

import { ProjectChatRoom } from "@/components/messages/project-chat-room";
import { requireProfile } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import { getProjectChatMessages, getProjectDetail } from "@/lib/data";

export const metadata: Metadata = {
  title: "Project chat",
};

type ProjectChatPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function ProjectChatPage({ params }: ProjectChatPageProps) {
  const { supabase, userId, profile } = await requireProfile();
  const { projectId } = await params;

  const detail = await getProjectDetail(supabase, projectId, userId);
  if (!detail || !detail.isOwner) {
    notFound();
  }

  const messages = await getProjectChatMessages(supabase, projectId, userId, 250);

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/messages"
        className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        My messages
      </Link>

      <header className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sun-soft text-ink">
            <Blocks className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold leading-tight text-ink sm:text-[2rem]">
              {detail.project.title}
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-muted">
              Project group chat
              <span aria-hidden="true">·</span>
              <Lock className="size-3.5" aria-hidden="true" />
              You + {detail.agents.length} {detail.agents.length === 1 ? "agent" : "agents"}
            </p>
          </div>
        </div>

        <Link
          href={`/projects/${detail.project.id}`}
          className="btn-outline self-start px-4 py-2.5 text-xs sm:self-auto"
        >
          Open project
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </header>

      <div className="mt-5">
        <ProjectChatRoom
          projectId={detail.project.id}
          projectTitle={detail.project.title}
          currentUser={{
            name: profile.name,
            username: profile.username,
            avatar_url: profile.avatar_url,
          }}
          agents={detail.agents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            mascot: agent.mascot,
          }))}
          initialMessages={messages}
          localMode={isLocalBackend()}
        />
      </div>
    </div>
  );
}
