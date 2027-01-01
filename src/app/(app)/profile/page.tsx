import type { Metadata } from "next";

import { ProfileView } from "@/components/profile/profile-view";
import { requireProfile } from "@/lib/auth";
import {
  getClassroomSummaries,
  getOwnProjectSummaries,
  getStarredProjectsForUser,
} from "@/lib/data";

export const metadata: Metadata = {
  title: "Your profile",
};

export default async function ProfilePage() {
  const { supabase, userId, profile } = await requireProfile();
  const [classrooms, projects, starredProjects] = await Promise.all([
    getClassroomSummaries(supabase, userId),
    getOwnProjectSummaries(supabase, userId),
    getStarredProjectsForUser(supabase, userId),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      <ProfileView
        profile={profile}
        isOwn
        classroomCount={classrooms.length}
        projects={projects}
        starredProjects={starredProjects}
      />
    </div>
  );
}
