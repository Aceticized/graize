import Link from "next/link";
import { CalendarDays, FolderOpen, Pencil, Star, Users } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { Mascot } from "@/components/mascot";
import { ProfileProjects } from "@/components/profile/profile-projects";
import { ProfileStarredProjects } from "@/components/profile/profile-starred-projects";
import type { Profile, ProjectSummary, StarredProjectSummary } from "@/lib/types";
import { formatMonthYear } from "@/lib/utils";

type ProfileViewProps = {
  profile: Profile;
  isOwn: boolean;
  classroomCount?: number;
  projects: ProjectSummary[];
  starredProjects?: StarredProjectSummary[];
};

export function ProfileView({
  profile,
  isOwn,
  classroomCount,
  projects,
  starredProjects,
}: ProfileViewProps) {
  const joined = formatMonthYear(profile.created_at);
  const stats = [
    ...(classroomCount !== undefined
      ? [
          {
            label: isOwn ? "My classes" : "Classes",
            value: String(classroomCount),
            icon: Users,
            iconClassName: "bg-sky text-white",
            cardClassName: "border-sky/30 bg-sky-soft",
          },
        ]
      : []),
    {
      label: isOwn ? "My projects" : "Shared projects",
      value: String(projects.length),
      icon: FolderOpen,
      iconClassName: "bg-acid text-ink",
      cardClassName: "border-acid bg-sun-soft",
    },
    ...(isOwn && starredProjects !== undefined
      ? [
          {
            label: "Starred privately",
            value: String(starredProjects.length),
            icon: Star,
            iconClassName: "bg-sun text-ink",
            cardClassName: "border-acid bg-sun-soft",
          },
        ]
      : []),
    {
      label: "Joined Graize",
      value: joined,
      icon: CalendarDays,
      iconClassName: "bg-mint text-white",
      cardClassName: "border-mint/40 bg-mint-soft",
    },
  ];

  return (
    <div className="space-y-6">
      <section
        aria-label={`${profile.name}'s profile`}
        className="relative overflow-hidden rounded-[30px] border-2 border-line bg-white shadow-[0_5px_0_var(--color-line)]"
      >
        {/* Cover */}
        <div className="relative h-36 overflow-hidden bg-sky sm:h-48">
          <div
            aria-hidden="true"
            className="dot-grid pointer-events-none absolute inset-0 opacity-70"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-20 size-56 rounded-full bg-sun sm:size-64"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 left-1/4 size-48 rounded-full bg-mint/60 blur-2xl"
          />
          <div className="absolute bottom-1 right-4 w-24 sm:right-8 sm:w-28">
            <Mascot />
          </div>
        </div>

        <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <Avatar
              profile={profile}
              size="xl"
              className="rounded-full ring-4 ring-white"
            />

            {isOwn ? (
              <Link href="/profile/edit" className="btn-primary self-start sm:self-auto">
                <Pencil className="size-5" aria-hidden="true" />
                Edit my profile
              </Link>
            ) : (
              <span className="inline-flex self-start items-center gap-2 rounded-full border-2 border-line bg-sun-soft px-3.5 py-2 text-sm font-extrabold text-ink sm:self-auto">
                <Star className="size-4 fill-acid text-ink" aria-hidden="true" />
                Graize friend
              </span>
            )}
          </div>

          <div className="mt-5">
            <h1 className="break-words text-3xl font-bold leading-tight text-ink sm:text-4xl">
              {profile.name}
            </h1>
            <p className="mt-1 text-base font-bold text-muted sm:text-lg">
              @{profile.username}
            </p>

            {profile.bio ? (
              <p className="mt-4 max-w-2xl whitespace-pre-wrap break-words text-base font-medium leading-relaxed text-ink/80">
                {profile.bio}
              </p>
            ) : isOwn ? (
              <div className="mt-4 flex max-w-xl flex-col gap-3 rounded-2xl border-2 border-dashed border-line-strong bg-paper/70 p-4 sm:flex-row sm:items-center">
                <p className="flex-1 text-base font-semibold leading-relaxed text-muted">
                  You haven&apos;t written an &ldquo;About me&rdquo; yet. Add
                  something fun about you!
                </p>
                <Link href="/profile/edit" className="btn-primary shrink-0 px-4 py-2.5 text-xs">
                  Add about me
                </Link>
              </div>
            ) : (
              <p className="mt-4 text-base font-medium italic text-muted">
                {profile.name} hasn&apos;t shared anything about themselves yet.
              </p>
            )}
          </div>

          <div
            aria-label="Profile highlights"
            className="mt-6 flex flex-wrap gap-2.5 border-t-2 border-line px-5 py-4 sm:px-8"
          >
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <span
                  key={stat.label}
                  className="inline-flex items-center gap-2 rounded-full bg-paper px-3.5 py-2 text-sm font-extrabold text-ink"
                >
                  <span
                    className={`grid size-6 place-items-center rounded-full ${stat.iconClassName}`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                  </span>
                  {stat.value}
                  <span className="font-bold text-muted">{stat.label}</span>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <ProfileProjects
        projects={projects}
        isOwn={isOwn}
        username={profile.username}
      />

      {isOwn && starredProjects !== undefined && (
        <ProfileStarredProjects projects={starredProjects} />
      )}
    </div>
  );
}
