import type { Metadata } from "next";
import Link from "next/link";
import { Blocks, Plus, Sparkles } from "lucide-react";

import { CommunityProjectList } from "@/components/projects/community-project-list";
import { ProjectCard } from "@/components/projects/project-card";
import { ProjectCreateForm } from "@/components/projects/project-create-form";
import { requireProfile } from "@/lib/auth";
import { getCommunityProjects, getOwnProjectSummaries } from "@/lib/data";

export const metadata: Metadata = {
  title: "Projects",
};

export default async function ProjectsPage() {
  const { supabase, userId } = await requireProfile();
  const [projects, communityProjects] = await Promise.all([
    getOwnProjectSummaries(supabase, userId),
    getCommunityProjects(supabase, userId, 6),
  ]);
  const publishedCount = projects.filter((project) => project.published).length;

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="eyebrow bg-clay-soft">My projects</p>
        <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
          My <span className="text-clay">Projects!</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Build real AI helpers with DeepSeek V4.1 Flash — like Scratch, but your
          sprites are agents who work in a tiny office. Just describe when to
          start, what “done” looks like, and which tools they may use.
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
        <section aria-labelledby="project-list-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="project-list-heading" className="text-2xl font-bold text-ink">
              Projects I made
            </h2>
            <span className="rounded-full border-2 border-line bg-white px-3 py-1 text-sm font-extrabold text-muted">
              {projects.length} {projects.length === 1 ? "project" : "projects"} ·{" "}
              {publishedCount} published
            </span>
          </div>

          {projects.length === 0 ? (
            <div className="mt-4 rounded-[28px] border-2 border-dashed border-line-strong bg-white p-6 text-center sm:p-10">
              <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-clay-soft text-clay">
                <Blocks className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-2xl font-bold leading-tight text-ink sm:text-3xl">
                Your first agent team is waiting!
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-base font-medium leading-relaxed text-muted">
                Use the box beside this one to make a project. We&apos;ll move Pip
                into your office with a starter recipe already built. Add your
                DeepSeek API key in the studio to bring the agents to life.
              </p>
              <Link href="#new-project" className="btn-primary mt-6">
                <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
                Make a project
              </Link>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {projects.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          <div id="new-project" className="card scroll-mt-24 p-6">
            <p className="eyebrow bg-sun-soft">New project</p>
            <h2 className="mt-4 text-3xl font-bold leading-tight text-ink">
              Make a new <span className="text-sky">helper team.</span>
            </h2>
            <p className="mt-2 text-base font-medium leading-relaxed text-muted">
              Give your project a name. Then add up to six agents — each one gets
              its own mascot, triggers, tools, and goal, and its own voice in the
              project group chat.
            </p>
            <div className="mt-5">
              <ProjectCreateForm />
            </div>
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border-2 border-dashed border-line-strong bg-sun-soft/60 p-3.5">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-clay" aria-hidden="true" />
              <p className="text-xs font-bold leading-snug text-ink">
                Tip: publish a project to show it on your profile in{" "}
                <span className="font-extrabold">Published projects</span>.
              </p>
            </div>
          </div>
        </aside>
      </div>

      <CommunityProjectList projects={communityProjects} />
    </div>
  );
}
