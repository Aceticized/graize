"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getActionUser, getAuthContext, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import type {
  ActionResult,
  AlarmResult,
  CountdownTimerResult,
  StopwatchActionResult,
} from "@/lib/form-state";
import {
  localControlStopwatch,
  localCreateTimer,
  localDeleteTimer,
  type StopwatchAction,
} from "@/lib/local/clock-extra";
import {
  localDismissClockAlert,
  localListPendingClockAlerts,
} from "@/lib/local/notifications";
import {
  localCreateAlarm,
  localDeleteAlarm,
  localSetAlarmEnabled,
} from "@/lib/local/time";
import { isServerSchedulerRunning } from "@/lib/projects/server-scheduler";
import type {
  Alarm,
  AlarmInput,
  ClockAlert,
  ClockAlertKind,
  CountdownTimer,
  Stopwatch,
} from "@/lib/types";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const alarmSchema = z.object({
  label: z.string().trim().max(80, "Label must be 80 characters or fewer."),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
});

export async function createAlarm(rawInput: AlarmInput): Promise<AlarmResult> {
  const parsed = alarmSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Choose a valid alarm time.",
    };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const alarm = await localCreateAlarm(userId, parsed.data);
      revalidatePath("/time");
      return { alarm };
    } catch (error) {
      console.error("[graize-local] Failed to create alarm:", error);
      return { error: "We couldn't save that alarm. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("alarms")
    .insert({
      user_id: userId,
      label: parsed.data.label,
      hour: parsed.data.hour,
      minute: parsed.data.minute,
    })
    .select("*")
    .single();

  if (error || !data) {
    console.error("Failed to create alarm:", error);
    return { error: "We couldn't save that alarm. Please try again." };
  }

  revalidatePath("/time");
  return { alarm: data as Alarm };
}

export async function setAlarmEnabled(
  alarmId: string,
  enabled: boolean,
): Promise<AlarmResult> {
  if (typeof alarmId !== "string" || !UUID_REGEX.test(alarmId)) {
    return { error: "That alarm couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const alarm = await localSetAlarmEnabled(userId, alarmId, Boolean(enabled));
      if (!alarm) return { error: "That alarm couldn't be found." };
      revalidatePath("/time");
      return { alarm };
    } catch (error) {
      console.error("[graize-local] Failed to update alarm:", error);
      return { error: "We couldn't update that alarm. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("alarms")
    .update({ enabled: Boolean(enabled) })
    .eq("id", alarmId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to update alarm:", error);
    return { error: "We couldn't update that alarm. Please try again." };
  }

  revalidatePath("/time");
  return { alarm: data as Alarm };
}

export async function deleteAlarm(alarmId: string): Promise<ActionResult> {
  if (typeof alarmId !== "string" || !UUID_REGEX.test(alarmId)) {
    return { error: "That alarm couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const deleted = await localDeleteAlarm(userId, alarmId);
      if (!deleted) return { error: "That alarm couldn't be found." };
      revalidatePath("/time");
      return {};
    } catch (error) {
      console.error("[graize-local] Failed to delete alarm:", error);
      return { error: "We couldn't delete that alarm. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("alarms")
    .delete()
    .eq("id", alarmId)
    .eq("user_id", userId)
    .select("id");

  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("Failed to delete alarm:", error);
    return { error: "We couldn't delete that alarm. Please try again." };
  }

  revalidatePath("/time");
  return {};
}

// ============================================================
// Persistent countdown timers (shared by Time UI + agents)
// ============================================================

const timerSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Give the timer a name.")
    .max(80, "Timer names must be 80 characters or fewer."),
  durationSeconds: z
    .number()
    .int()
    .min(1, "Timers must be at least 1 second.")
    .max(86400, "Timers can be up to 24 hours."),
});

export async function createCountdownTimer(
  rawLabel: string,
  rawDurationSeconds: number,
): Promise<CountdownTimerResult> {
  const parsed = timerSchema.safeParse({
    label: rawLabel,
    durationSeconds: rawDurationSeconds,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the timer length." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const timer = await localCreateTimer(userId, {
        label: parsed.data.label,
        durationSeconds: parsed.data.durationSeconds,
        agentId: null,
      });
      revalidatePath("/time");
      return { timer };
    } catch (error) {
      console.error("[graize-local] Failed to create timer:", error);
      return { error: "We couldn't save that timer. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  const startedAt = new Date();
  const endsAt = new Date(startedAt.getTime() + parsed.data.durationSeconds * 1000);
  const { data, error } = await supabase
    .from("countdown_timers")
    .insert({
      user_id: userId,
      label: parsed.data.label,
      duration_seconds: parsed.data.durationSeconds,
      started_at: startedAt.toISOString(),
      ends_at: endsAt.toISOString(),
    })
    .select("*")
    .single();
  if (error || !data) {
    console.error("Failed to create timer:", error);
    return { error: "We couldn't save that timer. Please try again." };
  }
  revalidatePath("/time");
  return { timer: data as CountdownTimer };
}

export async function deleteCountdownTimer(timerId: string): Promise<ActionResult> {
  if (typeof timerId !== "string" || !UUID_REGEX.test(timerId)) {
    return { error: "That timer couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const deleted = await localDeleteTimer(userId, timerId);
    if (!deleted) return { error: "That timer couldn't be found." };
    revalidatePath("/time");
    return {};
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("countdown_timers")
    .delete()
    .eq("id", timerId)
    .eq("user_id", userId)
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("Failed to delete timer:", error);
    return { error: "That timer couldn't be found." };
  }
  revalidatePath("/time");
  return {};
}

// ============================================================
// Persistent stopwatches (shared by Time UI + agents)
// ============================================================

const stopwatchActionSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Give the stopwatch a name.")
    .max(80, "Stopwatch names must be 80 characters or fewer."),
  action: z.enum(["start", "stop", "reset", "read"]),
});

export async function controlStopwatch(
  rawLabel: string,
  rawAction: StopwatchAction,
): Promise<StopwatchActionResult> {
  const parsed = stopwatchActionSchema.safeParse({
    label: rawLabel,
    action: rawAction,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the stopwatch name." };
  }
  const { label, action } = parsed.data;

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const result = await localControlStopwatch(userId, { label, action });
      if (!result) {
        return { error: action === "start" ? "The stopwatch couldn't start." : "No stopwatch with that name yet." };
      }
      revalidatePath("/time");
      return { stopwatch: result.stopwatch, elapsedMs: result.elapsedMs };
    } catch (error) {
      console.error("[graize-local] Failed to control stopwatch:", error);
      return { error: "We couldn't update that stopwatch. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();

  const { data: existingRows, error: readError } = await supabase
    .from("stopwatches")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (readError) {
    console.error("Failed to read stopwatches:", readError);
    return { error: "We couldn't read your stopwatches. Please try again." };
  }
  const rows = ((existingRows ?? []) as Array<Omit<Stopwatch, "accumulated_ms"> & { accumulated_ms: number | string }>).map(
    (row) => ({ ...row, accumulated_ms: Number(row.accumulated_ms) }),
  );
  const existing = rows.find((row) => row.label.toLowerCase() === label.toLowerCase()) ?? null;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const elapsedFor = (row: Stopwatch) =>
    row.running && row.started_at
      ? row.accumulated_ms + Math.max(0, nowMs - Date.parse(row.started_at))
      : row.accumulated_ms;

  if (!existing) {
    if (action !== "start") return { error: "No stopwatch with that name yet." };
    const { data, error } = await supabase
      .from("stopwatches")
      .insert({ user_id: userId, label, running: true, started_at: nowIso, accumulated_ms: 0 })
      .select("*")
      .single();
    if (error || !data) {
      console.error("Failed to start stopwatch:", error);
      return { error: "We couldn't start that stopwatch. Please try again." };
    }
    revalidatePath("/time");
    const stopwatch = { ...(data as Stopwatch), accumulated_ms: Number((data as Stopwatch).accumulated_ms) };
    return { stopwatch, elapsedMs: 0 };
  }

  let running = existing.running;
  let startedAt = existing.started_at;
  let accumulated = existing.accumulated_ms;
  if (action === "start" && !existing.running) {
    running = true;
    startedAt = nowIso;
  } else if (action === "stop" && existing.running) {
    accumulated = elapsedFor(existing);
    running = false;
    startedAt = null;
  } else if (action === "reset") {
    running = false;
    startedAt = null;
    accumulated = 0;
  }

  if (action === "read") {
    return { stopwatch: existing, elapsedMs: elapsedFor(existing) };
  }

  const { data, error } = await supabase
    .from("stopwatches")
    .update({ running, started_at: startedAt, accumulated_ms: Math.round(accumulated) })
    .eq("id", existing.id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error || !data) {
    console.error("Failed to update stopwatch:", error);
    return { error: "We couldn't update that stopwatch. Please try again." };
  }
  revalidatePath("/time");
  const stopwatch = { ...(data as Stopwatch), accumulated_ms: Number((data as Stopwatch).accumulated_ms) };
  const elapsedMs = stopwatch.running && stopwatch.started_at
    ? stopwatch.accumulated_ms + Math.max(0, nowMs - Date.parse(stopwatch.started_at))
    : stopwatch.accumulated_ms;
  return { stopwatch, elapsedMs };
}

// ============================================================
// Server-generated clock alerts (alarms + finished timers)
// ============================================================

export type ClockAlertsResult = {
  ok: boolean;
  alerts: ClockAlert[];
  schedulerActive: boolean;
  error?: string;
};

function mapSupabaseClockAlert(row: Record<string, unknown>): ClockAlert {
  const kind: ClockAlertKind =
    row.kind === "alarm_ring" ? "alarm_ring" : "timer_finished";
  const data =
    typeof row.data === "object" && row.data !== null && !Array.isArray(row.data)
      ? (row.data as Record<string, unknown>)
      : {};
  return {
    id: String(row.id),
    kind,
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    data,
    created_at: String(row.created_at ?? ""),
  };
}

/** Pending alarm/timer alerts created by the server scheduler. */
export async function fetchPendingClockAlerts(): Promise<ClockAlertsResult> {
  const schedulerActive = isServerSchedulerRunning();
  const context = await getAuthContext();
  if (!context.userId) {
    return { ok: false, alerts: [], schedulerActive, error: "You need to be signed in." };
  }

  try {
    if (isLocalBackend()) {
      const alerts = await localListPendingClockAlerts(context.userId);
      return { ok: true, alerts, schedulerActive };
    }
    if (!context.supabase) {
      return { ok: false, alerts: [], schedulerActive };
    }
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await context.supabase
      .from("user_notifications")
      .select("id, kind, title, body, data, created_at")
      .eq("user_id", context.userId)
      .is("read_at", null)
      .in("kind", ["alarm_ring", "timer_finished"])
      .gt("created_at", cutoff)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(5);
    if (error) {
      console.error("Failed to load clock alerts:", error);
      return { ok: false, alerts: [], schedulerActive };
    }
    return {
      ok: true,
      alerts: ((data ?? []) as Array<Record<string, unknown>>).map(mapSupabaseClockAlert),
      schedulerActive,
    };
  } catch (error) {
    console.error("fetchPendingClockAlerts failed:", error);
    return { ok: false, alerts: [], schedulerActive };
  }
}

export async function dismissClockAlert(alertId: string): Promise<ActionResult> {
  if (typeof alertId !== "string" || !UUID_REGEX.test(alertId)) {
    return { error: "That alert couldn't be found." };
  }
  const context = await getAuthContext();
  if (!context.userId) return { error: "You need to be signed in." };

  try {
    if (isLocalBackend()) {
      await localDismissClockAlert(context.userId, alertId);
      return {};
    }
    if (!context.supabase) return { error: SUPABASE_SETUP_MESSAGE };
    const { error } = await context.supabase
      .from("user_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", alertId)
      .eq("user_id", context.userId);
    if (error) {
      console.error("Failed to dismiss clock alert:", error);
      return { error: "We couldn't dismiss that alert." };
    }
    return {};
  } catch (error) {
    console.error("dismissClockAlert failed:", error);
    return { error: "We couldn't dismiss that alert." };
  }
}
