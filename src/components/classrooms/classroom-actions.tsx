"use client";

import { useState, useTransition } from "react";
import { CircleAlert, DoorOpen, LoaderCircle, Trash2 } from "lucide-react";

import { deleteClassroom, leaveClassroom } from "@/actions/classrooms";
import type { ClassroomRole } from "@/lib/types";

type ClassroomActionsProps = {
  classroomId: string;
  classroomName: string;
  role: ClassroomRole;
};

export function ClassroomActions({
  classroomId,
  classroomName,
  role,
}: ClassroomActionsProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const isOwner = role === "owner";

  function handleAction() {
    setError(null);

    const confirmed = window.confirm(
      isOwner
        ? `Delete "${classroomName}"? Everyone will be removed from this class and it can't be undone.`
        : `Leave "${classroomName}"? You'll need the class code to join again.`,
    );

    if (!confirmed) return;

    startTransition(async () => {
      const result = isOwner
        ? await deleteClassroom(classroomId)
        : await leaveClassroom(classroomId);

      if (result?.error) {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        onClick={handleAction}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-muted transition hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-acid disabled:cursor-not-allowed disabled:opacity-55"
      >
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        ) : isOwner ? (
          <Trash2 className="size-3.5" aria-hidden="true" />
        ) : (
          <DoorOpen className="size-3.5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">
          {pending
            ? isOwner
              ? "Deleting…"
              : "Leaving…"
            : isOwner
              ? "Delete class"
              : "Leave class"}
        </span>
        <span className="sm:hidden">
          {pending
            ? isOwner
              ? "Deleting…"
              : "Leaving…"
            : isOwner
              ? "Delete"
              : "Leave"}
        </span>
      </button>
      {error && (
        <p
          role="alert"
          className="flex max-w-xs items-start gap-1.5 text-xs font-semibold leading-relaxed text-danger sm:text-right"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
