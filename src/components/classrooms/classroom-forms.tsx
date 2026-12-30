"use client";

import { useActionState, useId, useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  Hash,
  LoaderCircle,
  Plus,
} from "lucide-react";

import { createClassroom, joinClassroom } from "@/actions/classrooms";
import type { ClassroomFormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";

const INITIAL_STATE: ClassroomFormState = {};

type JoinClassroomFormProps = {
  variant?: "default" | "dark";
};

export function JoinClassroomForm({ variant = "default" }: JoinClassroomFormProps) {
  const [state, formAction, pending] = useActionState(joinClassroom, INITIAL_STATE);
  const [code, setCode] = useState("");
  const inputId = useId();
  const errorId = useId();
  const dark = variant === "dark";
  const codeError = state?.errors?.code?.[0];
  const message = state?.message;

  return (
    <form action={formAction} className="w-full" noValidate>
      <label htmlFor={inputId} className="sr-only">
        Class code
      </label>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Hash
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2",
              dark ? "text-acid" : "text-muted",
            )}
          />
          <input
            id={inputId}
            name="code"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="X7K2QP"
            required
            maxLength={6}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? errorId : undefined}
            className={cn(
              "field pl-11 font-mono uppercase tracking-[0.22em] placeholder:tracking-[0.22em]",
              dark && "field-dark",
            )}
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className={cn("shrink-0", dark ? "btn-acid" : "btn-primary")}
        >
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Joining…
            </>
          ) : (
            <>
              Join class
              <ArrowRight className="size-5" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {codeError && (
        <p
          id={errorId}
          role="alert"
          className={cn(
            "mt-2.5 flex items-start gap-2 text-sm font-semibold",
            dark ? "text-[#FFE7E3]" : "text-danger",
          )}
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {codeError}
        </p>
      )}

      {message && (
        <p
          role="alert"
          className={cn(
            "mt-2.5 flex items-start gap-2 text-sm font-semibold",
            dark ? "text-[#FFE7E3]" : "text-danger",
          )}
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
      )}
    </form>
  );
}

type CreateClassroomFormProps = {
  variant?: "default" | "dark";
};

export function CreateClassroomForm({ variant = "default" }: CreateClassroomFormProps) {
  const [state, formAction, pending] = useActionState(createClassroom, INITIAL_STATE);
  const [name, setName] = useState("");
  const inputId = useId();
  const errorId = useId();
  const dark = variant === "dark";
  const nameError = state?.errors?.name?.[0];
  const message = state?.message;

  return (
    <form action={formAction} className="w-full" noValidate>
      <label
        htmlFor={inputId}
        className={cn("mb-2 block text-sm font-bold", dark ? "text-paper" : "text-ink")}
      >
        Class name
      </label>
      <input
        id={inputId}
        name="name"
        type="text"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="e.g. Creative Coding"
        required
        minLength={3}
        maxLength={60}
        autoComplete="off"
        aria-invalid={Boolean(nameError)}
        aria-describedby={nameError ? errorId : undefined}
        className={cn("field", dark && "field-dark")}
      />

      {nameError && (
        <p
          id={errorId}
          role="alert"
          className={cn(
            "mt-2 flex items-start gap-2 text-sm font-semibold",
            dark ? "text-[#FFE7E3]" : "text-danger",
          )}
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {nameError}
        </p>
      )}

      {message && (
        <p
          role="alert"
          className={cn(
            "mt-2 flex items-start gap-2 text-sm font-semibold",
            dark ? "text-[#FFE7E3]" : "text-danger",
          )}
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className={cn("mt-4 w-full", dark ? "btn-acid" : "btn-primary")}
      >
        {pending ? (
          <>
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Creating…
          </>
        ) : (
          <>
            <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
            Create class
          </>
        )}
      </button>
      <p
        className={cn(
          "mt-3 text-sm font-semibold leading-relaxed",
          dark ? "text-white/80" : "text-muted",
        )}
      >
        We&apos;ll give you a special 6-letter code to share with your friends.
      </p>
    </form>
  );
}

export function ClassroomAddPanel() {
  const [mode, setMode] = useState<"join" | "create">("join");

  return (
    <div id="add-class" className="card scroll-mt-24 p-6">
      <p className="eyebrow bg-sun-soft">Add a class</p>
      <h2 className="mt-4 text-3xl font-bold leading-tight text-ink">
        Join or make a <span className="text-sky">class.</span>
      </h2>
      <p className="mt-2 text-base font-medium leading-relaxed text-muted">
        Got a code from your teacher or friend? Join their class. Want to start
        your own? Make one in a snap!
      </p>

      <div
        role="group"
        aria-label="Add a class"
        className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-paper p-1.5"
      >
        <button
          type="button"
          onClick={() => setMode("join")}
          aria-pressed={mode === "join"}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
            mode === "join"
              ? "bg-sky text-white shadow-[0_3px_0_#2B46C7]"
              : "text-muted hover:text-ink",
          )}
        >
          <Hash className="size-4" aria-hidden="true" />
          Join with code
        </button>
        <button
          type="button"
          onClick={() => setMode("create")}
          aria-pressed={mode === "create"}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
            mode === "create"
              ? "bg-sky text-white shadow-[0_3px_0_#2B46C7]"
              : "text-muted hover:text-ink",
          )}
        >
          <Plus className="size-4" strokeWidth={2.8} aria-hidden="true" />
          Make a class
        </button>
      </div>

      <div className="mt-5">
        {mode === "join" ? <JoinClassroomForm /> : <CreateClassroomForm />}
      </div>
    </div>
  );
}
