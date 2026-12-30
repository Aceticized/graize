"use client";

import { useActionState, useId } from "react";
import { CircleAlert, LoaderCircle, Plus } from "lucide-react";

import { createProject } from "@/actions/projects";
import type { ProjectFormState } from "@/lib/form-state";

const INITIAL_STATE: ProjectFormState = {};

export function ProjectCreateForm() {
  const [state, formAction, pending] = useActionState(createProject, INITIAL_STATE);
  const titleId = useId();
  const descriptionId = useId();
  const titleError = state?.errors?.title?.[0];
  const descriptionError = state?.errors?.description?.[0];

  return (
    <form action={formAction} className="w-full" noValidate>
      <label htmlFor={titleId} className="mb-2 block text-sm font-extrabold text-ink">
        Project name
      </label>
      <input
        id={titleId}
        name="title"
        type="text"
        placeholder="e.g. Homework Helper Crew"
        required
        minLength={2}
        maxLength={80}
        autoComplete="off"
        aria-invalid={Boolean(titleError)}
        aria-describedby={titleError ? `${titleId}-error` : undefined}
        className="field"
      />
      {titleError && (
        <p
          id={`${titleId}-error`}
          role="alert"
          className="mt-2 flex items-start gap-2 text-sm font-semibold text-danger"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {titleError}
        </p>
      )}

      <label
        htmlFor={descriptionId}
        className="mb-2 mt-4 block text-sm font-extrabold text-ink"
      >
        What will it do?{" "}
        <span className="font-bold text-muted">(optional)</span>
      </label>
      <textarea
        id={descriptionId}
        name="description"
        rows={3}
        maxLength={400}
        placeholder="e.g. My agents make a study plan, set a homework alarm, and cheer me on."
        aria-invalid={Boolean(descriptionError)}
        aria-describedby={descriptionError ? `${descriptionId}-error` : undefined}
        className="field resize-y"
      />
      {descriptionError && (
        <p
          id={`${descriptionId}-error`}
          role="alert"
          className="mt-2 flex items-start gap-2 text-sm font-semibold text-danger"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {descriptionError}
        </p>
      )}

      {state?.message && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 text-sm font-semibold text-danger"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary mt-4 w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Building your office…
          </>
        ) : (
          <>
            <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
            Make project
          </>
        )}
      </button>
      <p className="mt-3 text-sm font-semibold leading-relaxed text-muted">
        We&apos;ll start you with Pip, a starter recipe, plus a tiny office and a
        project group chat. You&apos;ll add a DeepSeek key inside the studio so
        your agents can think and use tools.
      </p>
    </form>
  );
}
