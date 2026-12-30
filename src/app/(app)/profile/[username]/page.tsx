import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { ProfileView } from "@/components/profile/profile-view";
import { requireProfile } from "@/lib/auth";
import { getProfileByUsername, getPublishedProjectSummaries } from "@/lib/data";

type PublicProfilePageProps = {
  params: Promise<{ username: string }>;
};

export async function generateMetadata({
  params,
}: PublicProfilePageProps): Promise<Metadata> {
  const { username } = await params;
  const cleaned = username.trim().toLowerCase().replace(/^@/, "");
  return { title: `@${cleaned}` };
}

export default async function PublicProfilePage({
  params,
}: PublicProfilePageProps) {
  const { username } = await params;
  const { supabase, userId } = await requireProfile();
  const cleaned = username.trim().toLowerCase().replace(/^@/, "");
  const profile = await getProfileByUsername(supabase, cleaned);

  if (!profile) {
    notFound();
  }

  if (profile.id === userId) {
    redirect("/profile");
  }

  const projects = await getPublishedProjectSummaries(supabase, profile.id, userId);

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/home"
        className="inline-flex items-center gap-1.5 rounded-full text-xs font-bold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-acid"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to home
      </Link>

      <div className="mt-4">
        <ProfileView profile={profile} isOwn={false} projects={projects} />
      </div>
    </div>
  );
}
