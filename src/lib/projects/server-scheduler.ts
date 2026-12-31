import "server-only";

import { isLocalBackend } from "@/lib/backend";
import { localProcessClockAlerts } from "@/lib/local/notifications";
import { localListSchedulerUsers } from "@/lib/local/scheduler";
import { buildDueClockNotifications } from "@/lib/projects/clock-alerts";
import { validTimeZoneOrNull } from "@/lib/projects/local-time";
import {
  executeTriggerClaims,
  runAgentTick,
  type TriggerClaim,
} from "@/lib/projects/trigger-engine";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import type { DbClient } from "@/lib/supabase/server";
import { serverDefaultTimeZone } from "@/lib/user-preferences";

const DEFAULT_INTERVAL_MS = 2_000;
const MIN_INTERVAL_MS = 250;
const MAX_INTERVAL_MS = 60_000;
const MAX_CONCURRENT_RUNS = 2;

type QueuedRun = {
  claim: TriggerClaim;
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  timeZone: string;
  apiKey: string;
};

type SchedulerState = {
  startedAt: string;
  intervalMs: number;
  timer: ReturnType<typeof setInterval> | null;
  ticking: boolean;
  lastTickAt: string | null;
  lastTickDurationMs: number | null;
  lastError: string | null;
  pendingRuns: QueuedRun[];
  activeRuns: number;
  runsStarted: number;
  runsFinished: number;
  missingServiceKeyLogged: boolean;
};

declare global {
  var __graizeServerScheduler: SchedulerState | undefined;
}

export type ServerSchedulerStatus = {
  running: boolean;
  startedAt: string | null;
  intervalMs: number;
  ticking: boolean;
  lastTickAt: string | null;
  lastTickDurationMs: number | null;
  lastError: string | null;
  queuedRuns: number;
  activeRuns: number;
};

function schedulerIntervalMs(): number {
  const raw = Number(process.env.GRAIZE_SCHEDULER_INTERVAL_MS);
  if (!Number.isFinite(raw)) return DEFAULT_INTERVAL_MS;
  return Math.max(MIN_INTERVAL_MS, Math.min(MAX_INTERVAL_MS, Math.trunc(raw)));
}

function schedulerDisabled(): boolean {
  const raw = process.env.GRAIZE_SCHEDULER_DISABLED?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function pumpRunQueue() {
  const state = globalThis.__graizeServerScheduler;
  if (!state) return;

  while (state.activeRuns < MAX_CONCURRENT_RUNS && state.pendingRuns.length > 0) {
    const job = state.pendingRuns.shift();
    if (!job) break;
    state.activeRuns += 1;
    state.runsStarted += 1;

    void executeTriggerClaims({
      supabase: job.supabase,
      userId: job.userId,
      ownerName: job.ownerName,
      timeZone: job.timeZone,
      apiKey: job.apiKey,
      claims: [job.claim],
    })
      .catch((error) => {
        console.error("[graize-scheduler] Triggered run failed:", error);
      })
      .finally(() => {
        const current = globalThis.__graizeServerScheduler;
        if (!current) return;
        current.activeRuns = Math.max(0, current.activeRuns - 1);
        current.runsFinished += 1;
        pumpRunQueue();
      });
  }
}

function enqueueRun(job: QueuedRun) {
  const state = globalThis.__graizeServerScheduler;
  if (!state) return;
  // Guard against an unbounded backlog if DeepSeek is very slow.
  if (state.pendingRuns.length >= 100) {
    console.warn("[graize-scheduler] Run queue is full; dropping a claimed run.");
    return;
  }
  state.pendingRuns.push(job);
  pumpRunQueue();
}

type ServiceClient = NonNullable<ReturnType<typeof getSupabaseServiceClient>>;

async function processSupabaseClockAlerts(
  client: ServiceClient,
  userId: string,
  timeZone: string,
  nowMs: number,
) {
  const nowIso = new Date(nowMs).toISOString();
  const [alarmsResult, timersResult] = await Promise.all([
    client
      .from("alarms")
      .select("id, label, hour, minute, enabled, created_at")
      .eq("user_id", userId)
      .eq("enabled", true),
    client
      .from("countdown_timers")
      .select("id, label, duration_seconds, ends_at")
      .eq("user_id", userId)
      .lte("ends_at", nowIso)
      .order("ends_at", { ascending: false })
      .limit(100),
  ]);

  if (alarmsResult.error) {
    console.error("[graize-scheduler] Failed to load alarms:", alarmsResult.error);
  }
  if (timersResult.error) {
    console.error("[graize-scheduler] Failed to load timers:", timersResult.error);
  }

  const due = buildDueClockNotifications({
    timeZone,
    nowMs,
    alarms: ((alarmsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      label: String(row.label ?? ""),
      hour: Number(row.hour),
      minute: Number(row.minute),
      enabled: Boolean(row.enabled),
      created_at: String(row.created_at ?? nowIso),
    })),
    timers: ((timersResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      label: String(row.label ?? "Timer"),
      duration_seconds: Number(row.duration_seconds),
      ends_at: String(row.ends_at ?? nowIso),
    })),
  });

  if (due.length === 0) return;
  const { error } = await client.from("user_notifications").upsert(
    due.map((alert) => ({
      user_id: userId,
      kind: alert.kind,
      title: alert.title,
      body: alert.body,
      data: alert.data,
      dedupe_key: alert.dedupeKey,
    })),
    { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
  );
  if (error) {
    console.error("[graize-scheduler] Failed to store clock alerts:", error);
  }
}

async function tickLocalScheduler() {
  const users = await localListSchedulerUsers();
  const envKey = process.env.DEEPSEEK_API_KEY?.trim() || null;

  for (const user of users) {
    const timeZone = validTimeZoneOrNull(user.timeZone) ?? serverDefaultTimeZone();
    const nowMs = Date.now();

    try {
      await localProcessClockAlerts(user.id, timeZone, nowMs);
    } catch (error) {
      console.error("[graize-scheduler] Clock alert check failed:", error);
    }

    const apiKey = user.apiKey?.trim() || envKey;
    if (!apiKey) continue;

    try {
      const { claims } = await runAgentTick({
        supabase: null,
        userId: user.id,
        ownerName: user.name,
        timeZone,
        apiKey,
        deferRuns: true,
      });
      for (const claim of claims) {
        enqueueRun({
          claim,
          supabase: null,
          userId: user.id,
          ownerName: user.name,
          timeZone,
          apiKey,
        });
      }
    } catch (error) {
      console.error(`[graize-scheduler] Trigger check failed for ${user.id}:`, error);
    }
  }
}

async function tickSupabaseScheduler() {
  const client = getSupabaseServiceClient();
  const state = globalThis.__graizeServerScheduler;
  if (!client) {
    if (state && !state.missingServiceKeyLogged) {
      state.missingServiceKeyLogged = true;
      console.info(
        "[graize-scheduler] SUPABASE_SERVICE_ROLE_KEY is not set; background server triggers are paused in Supabase mode.",
      );
    }
    return;
  }

  const db = client as unknown as DbClient;
  const envKey = process.env.DEEPSEEK_API_KEY?.trim() || null;

  const [profilesResult, settingsResult, prefsResult] = await Promise.all([
    client.from("profiles").select("id, name").limit(1000),
    client.from("user_ai_settings").select("user_id, deepseek_api_key"),
    client.from("user_preferences").select("user_id, time_zone"),
  ]);

  if (profilesResult.error) {
    console.error("[graize-scheduler] Failed to list profiles:", profilesResult.error);
  }
  const settings = new Map<string, string>();
  for (const row of (settingsResult.data ?? []) as Array<{
    user_id: string;
    deepseek_api_key: string | null;
  }>) {
    if (row.deepseek_api_key?.trim()) settings.set(row.user_id, row.deepseek_api_key.trim());
  }
  const timeZones = new Map<string, string>();
  for (const row of (prefsResult.data ?? []) as Array<{
    user_id: string;
    time_zone: string | null;
  }>) {
    if (row.time_zone) timeZones.set(row.user_id, row.time_zone);
  }

  for (const profile of (profilesResult.data ?? []) as Array<{ id: string; name: string }>) {
    const timeZone =
      validTimeZoneOrNull(timeZones.get(profile.id)) ?? serverDefaultTimeZone();
    const nowMs = Date.now();

    try {
      await processSupabaseClockAlerts(client, profile.id, timeZone, nowMs);
    } catch (error) {
      console.error("[graize-scheduler] Clock alert check failed:", error);
    }

    const apiKey = settings.get(profile.id) || envKey;
    if (!apiKey) continue;

    try {
      const { claims } = await runAgentTick({
        supabase: db,
        userId: profile.id,
        ownerName: profile.name,
        timeZone,
        apiKey,
        deferRuns: true,
      });
      for (const claim of claims) {
        enqueueRun({
          claim,
          supabase: db,
          userId: profile.id,
          ownerName: profile.name,
          timeZone,
          apiKey,
        });
      }
    } catch (error) {
      console.error(`[graize-scheduler] Trigger check failed for ${profile.id}:`, error);
    }
  }
}

/** Runs one server-side scheduler sweep. Exported for tests and diagnostics. */
export async function runServerSchedulerTick(): Promise<void> {
  const state = globalThis.__graizeServerScheduler;
  if (!state || state.ticking) return;

  state.ticking = true;
  const started = Date.now();
  try {
    if (isLocalBackend()) {
      await tickLocalScheduler();
    } else {
      await tickSupabaseScheduler();
    }
    state.lastError = null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    state.lastError = message;
    console.error("[graize-scheduler] Scheduler tick failed:", error);
  } finally {
    state.ticking = false;
    state.lastTickAt = new Date().toISOString();
    state.lastTickDurationMs = Date.now() - started;
  }
}

/**
 * Starts the persistent Node.js background loop. Called from
 * `src/instrumentation.ts` when the Next.js server boots, so triggers keep
 * running even when every browser tab is closed.
 */
export function startServerScheduler(): void {
  if (schedulerDisabled()) {
    console.info("[graize-scheduler] Disabled via GRAIZE_SCHEDULER_DISABLED.");
    return;
  }
  if (globalThis.__graizeServerScheduler?.timer) return;

  const intervalMs = schedulerIntervalMs();
  const state: SchedulerState = {
    startedAt: new Date().toISOString(),
    intervalMs,
    timer: null,
    ticking: false,
    lastTickAt: null,
    lastTickDurationMs: null,
    lastError: null,
    pendingRuns: [],
    activeRuns: 0,
    runsStarted: 0,
    runsFinished: 0,
    missingServiceKeyLogged: false,
  };
  globalThis.__graizeServerScheduler = state;

  state.timer = setInterval(() => {
    void runServerSchedulerTick();
  }, intervalMs);
  // Node keeps the HTTP server alive; don't keep a stray process alive only
  // for the scheduler during tools/tests.
  state.timer.unref?.();

  console.info(
    `[graize-scheduler] Server-side trigger scheduler started (every ${intervalMs} ms).`,
  );
  setTimeout(() => {
    void runServerSchedulerTick();
  }, 250).unref?.();
}

export function isServerSchedulerRunning(): boolean {
  return Boolean(globalThis.__graizeServerScheduler?.timer);
}

export function getServerSchedulerStatus(): ServerSchedulerStatus {
  const state = globalThis.__graizeServerScheduler;
  if (!state) {
    return {
      running: false,
      startedAt: null,
      intervalMs: 0,
      ticking: false,
      lastTickAt: null,
      lastTickDurationMs: null,
      lastError: null,
      queuedRuns: 0,
      activeRuns: 0,
    };
  }
  return {
    running: Boolean(state.timer),
    startedAt: state.startedAt,
    intervalMs: state.intervalMs,
    ticking: state.ticking,
    lastTickAt: state.lastTickAt,
    lastTickDurationMs: state.lastTickDurationMs,
    lastError: state.lastError,
    queuedRuns: state.pendingRuns.length,
    activeRuns: state.activeRuns,
  };
}
