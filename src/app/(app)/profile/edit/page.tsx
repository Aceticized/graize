import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { AvatarUploader } from "@/components/profile/avatar-uploader";
import { ProfileEditForm } from "@/components/profile/profile-edit-form";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Edit profile",
};

export default async function EditProfilePage() {
  const { profile } = await requireProfile();

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/profile"
        className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to my profile
      </Link>

      <header className="mt-4">
        <p className="eyebrow bg-sun-soft">All about me</p>
        <h1 className="mt-4 text-[2.3rem] font-bold leading-[1.02] text-ink sm:text-[2.9rem]">
          Edit my <span className="text-clay">profile!</span>
        </h1>
        <p className="mt-3 max-w-xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Change your photo, your name, or your about-me. It&apos;s all about
          you!
        </p>
      </header>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] lg:items-start">
        <AvatarUploader profile={profile} />

        <section className="card p-6 sm:p-8" aria-labelledby="about-you-heading">
          <p className="eyebrow bg-sky-soft">About me</p>
          <h2
            id="about-you-heading"
            className="mt-3 text-2xl font-bold leading-tight text-ink"
          >
            My details
          </h2>
          <p className="mt-2 text-base font-medium leading-relaxed text-muted">
            Keep it simple: the name your friends know and a little bit about
            what you like.
          </p>

          <ProfileEditForm profile={profile} />
        </section>
      </div>
    </div>
  );
}
