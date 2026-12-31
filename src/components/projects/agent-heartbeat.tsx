"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CircleCheck,
  MessageCircle,
  TriangleAlert,
  X,
} from "lucide-react";

import { fetchTriggerUpdates, tickAgentTriggers } from "@/actions/projects";
import { syncClientTimeZone } from "@/actions/preferences";
import { AgentMascot } from "@/components/projects/agent-mascot";
import type { TriggeredRunInfo } from "@/lib/projects/run-types";
import { isMascotId } from "@/lib/projects/blocks";

const POLL_MS = 5_000;

function clientTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * Automatic agent triggers now run in the Node.js server process (see
 * `server-scheduler.ts`), so they keep working with every tab closed. This
 * small signed-in helper remembers the browser's timezone for the server and
 * polls for runs the scheduler already completed so it can show the same
 * "agent ran" toasts. If the server scheduler is unavailable (for example an
 * ephemeral serverless deployment), it falls back to the old in-tab tick.
 */
export function AgentHeartbeat() {
  const [toasts, setToasts] = useState<TriggeredRunInfo[]>([]);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const sinceRef = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    const timeZone = clientTimeZone();
    let timer: ReturnType<typeof setInterval> | null = null;

    void syncClientTimeZone(timeZone).catch(() => undefined);

    function pushRuns(runs: TriggeredRunInfo[]) {
      if (runs.length === 0) return;
      setToasts((previous) => {
        const seen = new Set(previous.map((toast) => toast.runId));
        const fresh = runs.filter((run) => !seen.has(run.runId));
        return [...fresh, ...previous].slice(0, 3);
      });
    }

    async function poll() {
      if (inFlight.current || document.visibilityState === "hidden") return;
      inFlight.current = true;
      try {
        const update = await fetchTriggerUpdates(sinceRef.current ?? undefined);
        if (update.asOf) sinceRef.current = update.asOf;
        if (!mounted.current) return;
        pushRuns(update.runs);

        if (!update.schedulerActive) {
          // Fallback only: the persistent server loop is the primary path.
          const result = await tickAgentTriggers({ timeZone });
          if (!mounted.current) return;
          pushRuns(result.runs ?? []);
        }
      } catch {
        // Polling is best-effort; the next poll will try again.
      } finally {
        inFlight.current = false;
      }
    }

    void poll();
    timer = setInterval(() => {
      void poll();
    }, POLL_MS);

    function handleVisibility() {
      if (document.visibilityState === "visible") void poll();
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      mounted.current = false;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => setToasts([]), 16_000);
    return () => clearTimeout(timer);
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 lg:bottom-5"
    >
      {toasts.map((toast) => {
        const mascot = isMascotId(toast.agentMascot) ? toast.agentMascot : "pip";
        return (
          <div
            key={toast.runId}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-[22px] border-2 border-ink bg-white p-3.5 shadow-[0_6px_0_rgba(43,42,76,0.25)]"
          >
            <span
              className="grid size-11 shrink-0 place-items-center rounded-2xl p-1"
              style={{ backgroundColor: "#FFF1BE" }}
            >
              <AgentMascot mascot={mascot} mood={toast.goalReached ? "cheer" : "happy"} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold leading-tight text-ink">
                {toast.agentName} ran in {toast.projectTitle}
              </p>
              <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-muted">
                Trigger: {toast.triggerText}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={
                    toast.goalReached
                      ? "inline-flex items-center gap-1 rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-extrabold text-ink"
                      : "inline-flex items-center gap-1 rounded-full bg-clay-soft px-2 py-0.5 text-[10px] font-extrabold text-ink"
                  }
                >
                  {toast.goalReached ? (
                    <CircleCheck className="size-3 text-mint" aria-hidden="true" />
                  ) : (
                    <TriangleAlert className="size-3 text-clay" aria-hidden="true" />
                  )}
                  {toast.goalReached ? "Goal reached" : "Needs a little help"}
                </span>
                <Link
                  href={`/messages/project/${toast.projectId}`}
                  onClick={() =>
                    setToasts((previous) =>
                      previous.filter((item) => item.runId !== toast.runId),
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sky underline decoration-acid decoration-4 underline-offset-2"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  Read project chat
                </Link>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss agent update"
              onClick={() =>
                setToasts((previous) => previous.filter((item) => item.runId !== toast.runId))
              }
              className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
