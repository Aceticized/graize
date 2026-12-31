import { getLocalTimeParts } from "@/lib/projects/local-time";
import { formatDurationWords } from "@/lib/projects/triggers";

export type ClockAlertTimerInput = {
  id: string;
  label: string;
  duration_seconds: number;
  ends_at: string;
};

export type ClockAlertAlarmInput = {
  id: string;
  label: string;
  hour: number;
  minute: number;
  enabled: boolean;
  created_at: string;
};

export type DueClockNotification = {
  kind: "alarm_ring" | "timer_finished";
  title: string;
  body: string;
  data: Record<string, unknown>;
  dedupeKey: string;
};

function clockTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Pure helper shared by the local and Supabase schedulers. It decides which
 * timer completions and alarm rings are due at `nowMs` in the owner's local
 * timezone and returns idempotent notification rows to insert.
 */
export function buildDueClockNotifications(input: {
  timers: ClockAlertTimerInput[];
  alarms: ClockAlertAlarmInput[];
  timeZone: string;
  nowMs: number;
}): DueClockNotification[] {
  const now = new Date(input.nowMs);
  const localNow = getLocalTimeParts(now, input.timeZone);
  const notifications: DueClockNotification[] = [];

  for (const timer of input.timers) {
    const endsMs = Date.parse(timer.ends_at);
    if (Number.isNaN(endsMs) || endsMs > input.nowMs) continue;
    notifications.push({
      kind: "timer_finished",
      title: "Time's up!",
      body: `Your ${formatDurationWords(timer.duration_seconds)} timer is done. Great job!`,
      data: {
        timerId: timer.id,
        label: timer.label,
        durationSeconds: timer.duration_seconds,
        endsAt: timer.ends_at,
      },
      dedupeKey: `timer:${timer.id}`,
    });
  }

  for (const alarm of input.alarms) {
    if (!alarm.enabled) continue;
    const time = clockTime(alarm.hour, alarm.minute);
    if (localNow.timeKey !== time) continue;

    const createdAtMs = Date.parse(alarm.created_at);
    // Match the browser UI rule: don't ring an alarm in the minute it was made.
    if (!Number.isNaN(createdAtMs) && input.nowMs - createdAtMs < 60_000) continue;

    notifications.push({
      kind: "alarm_ring",
      title: alarm.label.trim() || "Alarm",
      body: `${localNow.timeLabel} · Ding ding! Time to wake up.`,
      data: {
        alarmId: alarm.id,
        hour: alarm.hour,
        minute: alarm.minute,
        label: alarm.label,
      },
      dedupeKey: `alarm:${alarm.id}:${localNow.dateKey}:${time}`,
    });
  }

  return notifications;
}
