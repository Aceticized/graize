"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CircleAlert, LoaderCircle, Trash2 } from "lucide-react";

import { removeAvatar, uploadAvatar } from "@/actions/profile";
import { Avatar } from "@/components/avatar";
import { AVATAR_MIME_TYPES, MAX_AVATAR_BYTES } from "@/lib/constants";
import type { Profile } from "@/lib/types";

type AvatarUploaderProps = {
  profile: Profile;
};

export function AvatarUploader({ profile }: AvatarUploaderProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, startRemoving] = useTransition();

  const busy = uploading || removing;

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);

    if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
      setError("Please choose a JPG, PNG, or WebP image.");
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setError("That photo is larger than 2 MB. Pick a smaller one and try again.");
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.set("avatar", file);
      const result = await uploadAvatar(formData);

      if (result?.error) {
        setError(result.error);
        return;
      }

      router.refresh();
    } catch (uploadError) {
      console.error("Avatar upload failed:", uploadError);
      setError("We couldn't upload that photo. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleRemove() {
    if (busy) return;
    if (!window.confirm("Remove your profile photo?")) return;

    setError(null);
    startRemoving(async () => {
      const result = await removeAvatar();
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section className="card p-6 sm:p-7" aria-labelledby="profile-photo-heading">
      <p className="eyebrow bg-sky-soft">My photo</p>
      <h2
        id="profile-photo-heading"
        className="mt-3 text-2xl font-bold leading-tight text-ink"
      >
        My photo
      </h2>
      <p className="mt-2 text-base font-medium leading-relaxed text-muted">
        Pick a picture that makes you smile! It will show up on your profile
        and next to your messages.
      </p>

      <div className="mt-6 flex flex-col items-center gap-5 text-center">
        <div className="relative">
          <Avatar profile={profile} size="xl" className="ring-4 ring-sun-soft" />
          {uploading && (
            <span className="absolute inset-0 grid place-items-center rounded-full bg-ink/55 text-paper">
              <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="btn-primary"
          >
            {uploading ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Uploading…
              </>
            ) : (
              <>
                <Camera className="size-4" aria-hidden="true" />
                {profile.avatar_url ? "Change photo" : "Choose a photo"}
              </>
            )}
          </button>

          {profile.avatar_url && (
            <button
              type="button"
              onClick={handleRemove}
              disabled={busy}
              className="btn-outline hover:border-danger hover:text-danger"
            >
              {removing ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              {removing ? "Removing…" : "Remove"}
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept={AVATAR_MIME_TYPES.join(",")}
          onChange={handleFileChange}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />

        <p className="text-sm font-semibold text-muted">
          JPG, PNG, or WebP · up to 2 MB
        </p>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-left text-sm font-semibold leading-relaxed text-danger"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
