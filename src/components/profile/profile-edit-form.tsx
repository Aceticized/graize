"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  AtSign,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Save,
} from "lucide-react";

import { updateProfile } from "@/actions/profile";
import type { ProfileFormState } from "@/lib/form-state";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

type ProfileEditFormProps = {
  profile: Profile;
};

const INITIAL_STATE: ProfileFormState = {};
const BIO_LIMIT = 280;

export function ProfileEditForm({ profile }: ProfileEditFormProps) {
  const [state, formAction, pending] = useActionState(updateProfile, INITIAL_STATE);
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const bioLength = bio.length;

  const nameError = state?.errors?.name?.[0];
  const bioError = state?.errors?.bio?.[0];

  return (
    <form action={formAction} className="mt-6 space-y-5" noValidate>
      {state?.message && (
        <div
          role={state.success ? "status" : "alert"}
          className={cn(
            "flex items-start gap-2.5 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold leading-relaxed",
            state.success
              ? "border-mint/40 bg-mint-soft text-ink"
              : "border-clay/30 bg-clay-soft text-ink",
          )}
        >
          {state.success ? (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-mint" aria-hidden="true" />
          ) : (
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
          )}
          <span>{state.message}</span>
        </div>
      )}

      <div>
        <label htmlFor="profile-name" className="field-label">
          My name
        </label>
        <input
          id="profile-name"
          name="name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          required
          minLength={2}
          maxLength={50}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? "profile-name-error" : "profile-name-hint"}
          className="field"
        />
        {nameError ? (
          <p
            id="profile-name-error"
            className="mt-1.5 text-sm font-bold text-danger"
          >
            {nameError}
          </p>
        ) : (
          <p id="profile-name-hint" className="mt-1.5 text-sm font-semibold text-muted">
            This is the name your friends will see in chats and on your profile.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="profile-username" className="field-label">
          My username
        </label>
        <div className="relative">
          <AtSign
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
          />
          <input
            id="profile-username"
            type="text"
            value={profile.username}
            readOnly
            disabled
            aria-describedby="profile-username-hint"
            className="field cursor-not-allowed bg-paper pl-11 text-muted"
          />
        </div>
        <p id="profile-username-hint" className="mt-1.5 text-sm font-semibold text-muted">
          Your username is your special login name. It stays the same!
        </p>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <label htmlFor="profile-bio" className="block text-sm font-extrabold text-ink">
            About me
          </label>
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums",
              bioLength > BIO_LIMIT
                ? "bg-danger-soft text-danger"
                : "bg-paper text-muted",
            )}
          >
            {bioLength}/{BIO_LIMIT}
          </span>
        </div>
        <textarea
          id="profile-bio"
          name="bio"
          value={bio}
          rows={5}
          maxLength={BIO_LIMIT}
          onChange={(event) => setBio(event.target.value)}
          placeholder="Tell friends a little about you — what you like, what you're good at, or a fun fact!"
          aria-invalid={Boolean(bioError)}
          aria-describedby={bioError ? "profile-bio-error" : "profile-bio-hint"}
          className="field min-h-32 resize-y font-medium leading-relaxed"
        />
        {bioError ? (
          <p id="profile-bio-error" className="mt-1.5 text-sm font-bold text-danger">
            {bioError}
          </p>
        ) : (
          <p id="profile-bio-hint" className="mt-1.5 text-sm font-semibold text-muted">
            Keep it short and sweet. Don&apos;t share private things like your
            address or phone number.
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t-2 border-line pt-5 sm:flex-row sm:items-center sm:justify-end">
        <Link href="/profile" className="btn-outline text-center">
          Cancel
        </Link>
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : (
            <>
              <Save className="size-5" aria-hidden="true" />
              Save
            </>
          )}
        </button>
      </div>
    </form>
  );
}
