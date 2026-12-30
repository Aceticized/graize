import "server-only";

import { withLocalUser } from "@/lib/local/db";
import type { CountdownTimer, Stopwatch } from "@/lib/types";

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type TimerRow = {
  id: string;
  user_id: string;
  label: string;
  duration_seconds: number | string;
  started_at: Date | string;
  ends_at: Date | string;
  agent_id: string | null;
  created_at: Date | string;
};

function mapTimer(row: TimerRow): CountdownTimer {
  return {
    id: row.id,
    user_id: row.user_id,
    label: row.label,
    duration_seconds: Number(row.duration_seconds),
    started_at: toIso(row.started_at) ?? "",
    ends_at: toIso(row.ends_at) ?? "",
    agent_id: row.agent_id,
    created_at: toIso(row.created_at) ?? "",
  };
}

const TIMER_COLUMNS =
  "id, user_id, label, duration_seconds, started_at, ends_at, agent_id, created_at";

export async function localListTimers(userId: string): Promise<CountdownTimer[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<TimerRow>(
      `select ${TIMER_COLUMNS}
       from public.countdown_timers
       where user_id = $1
       order by ends_at desc
       limit 100`,
      [userId],
    );
    return result.rows.map(mapTimer);
  });
}

export async function localCreateTimer(
  userId: string,
  input: { label: string; durationSeconds: number; agentId: string | null },
): Promise<CountdownTimer> {
  const startedAt = new Date();
  const endsAt = new Date(startedAt.getTime() + input.durationSeconds * 1000);
  return withLocalUser(userId, async (db) => {
    const result = await db.query<TimerRow>(
      `insert into public.countdown_timers
         (user_id, label, duration_seconds, started_at, ends_at, agent_id)
       values ($1, $2, $3, $4, $5, $6)
       returning ${TIMER_COLUMNS}`,
      [
        userId,
        input.label,
        input.durationSeconds,
        startedAt.toISOString(),
        endsAt.toISOString(),
        input.agentId,
      ],
    );
    return mapTimer(result.rows[0]);
  });
}

export async function localDeleteTimer(userId: string, timerId: string): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.countdown_timers where id = $1 and user_id = $2 returning id`,
      [timerId, userId],
    );
    return result.rows.length > 0;
  });
}

type StopwatchRow = {
  id: string;
  user_id: string;
  label: string;
  running: boolean;
  started_at: Date | string | null;
  accumulated_ms: number | string | bigint;
  agent_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function mapStopwatch(row: StopwatchRow): Stopwatch {
  return {
    id: row.id,
    user_id: row.user_id,
    label: row.label,
    running: row.running,
    started_at: toIso(row.started_at),
    accumulated_ms: Number(row.accumulated_ms),
    agent_id: row.agent_id,
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

const STOPWATCH_COLUMNS =
  "id, user_id, label, running, started_at, accumulated_ms, agent_id, created_at, updated_at";

function elapsedFor(stopwatch: Stopwatch, nowMs: number): number {
  if (!stopwatch.running || !stopwatch.started_at) return stopwatch.accumulated_ms;
  const started = Date.parse(stopwatch.started_at);
  return stopwatch.accumulated_ms + Math.max(0, nowMs - started);
}

export async function localListStopwatches(userId: string): Promise<Stopwatch[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<StopwatchRow>(
      `select ${STOPWATCH_COLUMNS}
       from public.stopwatches
       where user_id = $1
       order by updated_at desc
       limit 50`,
      [userId],
    );
    return result.rows.map(mapStopwatch);
  });
}

export type StopwatchAction = "start" | "stop" | "reset" | "read";

export async function localControlStopwatch(
  userId: string,
  input: { label: string; action: StopwatchAction; agentId?: string | null },
): Promise<{ stopwatch: Stopwatch; elapsedMs: number } | null> {
  return withLocalUser(userId, async (db) => {
    const existingResult = await db.query<StopwatchRow>(
      `select ${STOPWATCH_COLUMNS}
       from public.stopwatches
       where user_id = $1 and lower(label) = lower($2)
       order by updated_at desc
       limit 1`,
      [userId, input.label],
    );
    const existing = existingResult.rows[0]
      ? mapStopwatch(existingResult.rows[0])
      : null;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (!existing) {
      if (input.action !== "start") return null;
      const result = await db.query<StopwatchRow>(
        `insert into public.stopwatches
           (user_id, label, running, started_at, accumulated_ms, agent_id)
         values ($1, $2, true, $3, 0, $4)
         returning ${STOPWATCH_COLUMNS}`,
        [userId, input.label, nowIso, input.agentId ?? null],
      );
      const stopwatch = mapStopwatch(result.rows[0]);
      return { stopwatch, elapsedMs: 0 };
    }

    if (input.action === "read") {
      return { stopwatch: existing, elapsedMs: elapsedFor(existing, nowMs) };
    }

    let running = existing.running;
    let startedAt = existing.started_at;
    let accumulated = existing.accumulated_ms;

    if (input.action === "start") {
      if (!existing.running) {
        running = true;
        startedAt = nowIso;
      }
    } else if (input.action === "stop") {
      if (existing.running) {
        accumulated = elapsedFor(existing, nowMs);
        running = false;
        startedAt = null;
      }
    } else if (input.action === "reset") {
      accumulated = 0;
      running = false;
      startedAt = null;
    }

    const result = await db.query<StopwatchRow>(
      `update public.stopwatches
       set running = $1, started_at = $2, accumulated_ms = $3
       where id = $4 and user_id = $5
       returning ${STOPWATCH_COLUMNS}`,
      [running, startedAt, Math.round(accumulated), existing.id, userId],
    );
    const stopwatch = mapStopwatch(result.rows[0]);
    return { stopwatch, elapsedMs: elapsedFor(stopwatch, nowMs) };
  });
}

export function stopwatchElapsedMs(stopwatch: Stopwatch, nowMs = Date.now()): number {
  return elapsedFor(stopwatch, nowMs);
}
