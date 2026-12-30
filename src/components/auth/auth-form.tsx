"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  Star,
} from "lucide-react";

import { logIn, signUp } from "@/actions/auth";
import type { AuthFormState } from "@/lib/form-state";

type AuthFormProps = {
  mode: "login" | "signup";
  notice?: string;
};

const INITIAL_STATE: AuthFormState = {};

export function AuthForm({ mode, notice }: AuthFormProps) {
  const isSignup = mode === "signup";
  const [state, formAction, pending] = useActionState(
    isSignup ? signUp : logIn,
    INITIAL_STATE,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const nameError = state?.errors?.name?.[0];
  const usernameError = state?.errors?.username?.[0];
  const passwordError = state?.errors?.password?.[0];

  return (
    <div className="rounded-[30px] border-2 border-line bg-white p-6 shadow-[0_5px_0_var(--color-line)] sm:p-8">
      <div className="mb-6">
        <p className="eyebrow">
          <Star className="size-3.5 fill-acid text-ink" aria-hidden="true" />
          {isSignup ? "New friend?" : "Welcome back!"}
        </p>
        <h1 className="mt-4 text-[2.35rem] font-bold leading-[1.02] text-ink sm:text-[2.65rem]">
          {isSignup ? (
            <>
              Join <span className="text-sky">Graize!</span>
            </>
          ) : (
            <>
              Hi <span className="text-sky">again!</span>
            </>
          )}
        </h1>
        <p className="mt-3 text-base font-medium leading-relaxed text-muted">
          {isSignup
            ? "All you need is your name, a username, and a secret password."
            : "Type your username and password to get back to your friends and classes."}
        </p>
      </div>

      {(state?.message || notice) && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-2xl border-2 border-clay/30 bg-clay-soft px-4 py-3.5 text-sm font-bold leading-relaxed text-ink"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
          <span>{state?.message ?? notice}</span>
        </div>
      )}

      <form action={formAction} className="space-y-5" noValidate>
        {isSignup && (
          <div>
            <label htmlFor="name" className="field-label">
              Your name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Maya Johnson"
              required
              minLength={2}
              maxLength={50}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "name-error" : "name-hint"}
              className="field"
            />
            {nameError ? (
              <p id="name-error" className="mt-1.5 text-sm font-bold text-danger">
                {nameError}
              </p>
            ) : (
              <p id="name-hint" className="mt-1.5 text-sm font-semibold text-muted">
                This is what your friends will see.
              </p>
            )}
          </div>
        )}

        <div>
          <label htmlFor="username" className="field-label">
            Username
          </label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-muted/60"
            >
              @
            </span>
            <input
              id="username"
              name="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="maya"
              required
              minLength={isSignup ? 3 : undefined}
              maxLength={isSignup ? 20 : undefined}
              aria-invalid={Boolean(usernameError)}
              aria-describedby={
                usernameError
                  ? "username-error"
                  : isSignup
                    ? "username-hint"
                    : undefined
              }
              className="field pl-10"
            />
          </div>
          {usernameError ? (
            <p id="username-error" className="mt-1.5 text-sm font-bold text-danger">
              {usernameError}
            </p>
          ) : isSignup ? (
            <p id="username-hint" className="mt-1.5 text-sm font-semibold leading-relaxed text-muted">
              3–20 lowercase letters, numbers, or underscores (like{" "}
              <span className="font-extrabold text-ink">superfox7</span>). No
              spaces! You&apos;ll use this to log in, and it stays the same.
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder={isSignup ? "At least 8 characters" : "Your secret password"}
              required
              minLength={isSignup ? 8 : undefined}
              maxLength={72}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={
                passwordError
                  ? "password-error"
                  : isSignup
                    ? "password-hint"
                    : undefined
              }
              className="field pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-muted transition hover:bg-sky-soft hover:text-sky focus-visible:ring-4 focus-visible:ring-sun"
            >
              {showPassword ? (
                <EyeOff className="size-5" aria-hidden="true" />
              ) : (
                <Eye className="size-5" aria-hidden="true" />
              )}
            </button>
          </div>
          {passwordError ? (
            <p id="password-error" className="mt-1.5 text-sm font-bold text-danger">
              {passwordError}
            </p>
          ) : isSignup ? (
            <p id="password-hint" className="mt-1.5 text-sm font-semibold leading-relaxed text-muted">
              At least 8 characters. Pick something only you know — don&apos;t
              share it with anyone!
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={pending}
          className="btn-primary w-full py-4 text-base"
        >
          {pending ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              {isSignup ? "Making your account…" : "Logging you in…"}
            </>
          ) : (
            <>
              {isSignup ? "Create my account" : "Log in"}
              <ArrowRight className="size-5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-sm font-bold text-muted">
        {isSignup ? "Already have an account?" : "New to Graize?"}{" "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-extrabold text-sky underline decoration-acid decoration-4 underline-offset-4 transition hover:text-sky-strong"
        >
          {isSignup ? "Log in" : "Create one"}
        </Link>
      </p>
    </div>
  );
}
