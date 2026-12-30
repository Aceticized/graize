"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, Trash2 } from "lucide-react";

import { deleteProject } from "@/actions/projects";

type ProjectDeleteButtonProps = {
  projectId: string;
  projectTitle: string;
};

export function ProjectDeleteButton({
  projectId,
  projectTitle,
}: ProjectDeleteButtonProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleDelete() {
    setError(null);
    if (
      !window.confirm(
        `Delete "${projectTitle}"? Its agents and blocks will be gone for good.`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await deleteProject(projectId);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleDelete}
        disabled={pending}
        aria-label={`Delete ${projectTitle}`}
        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-extrabold text-muted transition hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-55"
      >
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Trash2 className="size-3.5" aria-hidden="true" />
        )}
        {pending ? "Deleting…" : "Delete"}
      </button>
      {error && (
        <p
          role="alert"
          className="flex max-w-[14rem] items-start gap-1 text-right text-[11px] font-semibold leading-snug text-danger"
        >
          <CircleAlert className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
