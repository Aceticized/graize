"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24">
      <span className="grid size-20 place-items-center rounded-3xl bg-sun-soft text-clay">
        <CircleAlert className="size-10" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-6 bg-clay-soft">Uh oh!</p>
      <h1 className="mt-4 text-4xl font-bold leading-[1.02] text-ink sm:text-5xl">
        Something went <span className="text-clay">wrong.</span>
      </h1>
      <p className="mt-4 max-w-md text-base font-medium leading-relaxed text-muted sm:text-lg">
        Don&apos;t worry — it&apos;s not your fault! Give it another try. If it
        still doesn&apos;t work, ask a grown-up to check that Graize is set up
        properly.
      </p>
      {error.digest && (
        <p className="mt-3 font-mono text-xs font-bold text-muted">
          Error reference: {error.digest}
        </p>
      )}
      <button type="button" onClick={reset} className="btn-primary mt-7">
        <RotateCcw className="size-5" aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}
