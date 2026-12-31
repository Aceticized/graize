import "server-only";

import { withLocalAdmin, withLocalUser } from "@/lib/local/db";
import { buildDueClockNotifications } from "@/lib/projects/clock-alerts";
import type { ClockAlert, ClockAlertKind } from "@/lib/types";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: unknown;
  created_at: Date | string;
};

function mapNotificationRow(row: NotificationRow): ClockAlert {
  const kind: ClockAlertKind =
    row.kind === "alarm_ring" ? "alarm_ring" : "timer_finished";
  const data =
    typeof row.data === "object" && row.data !== null && !Array.isArray(row.data)
      ? (row.data as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    kind,
    title: row.title,
    body: row.body,
    data,
    created_at: toIso(row.created_at),
  };
}

/**
 * Called by the server-side scheduler. It evaluates alarms and saved countdown
 * timers for one user and inserts durable notifications with dedupe keys so a
 * ring/timer-finished event is recorded exactly once, even with no tab open.
 */
export async function localProcessClockAlerts(
  userId: string,
  timeZone: string,
  nowMs: number,
): Promise<number> {
  return withLocalAdmin(async (db) => {
    const alarmsResult = await db.query<{
      id: string;
      label: string;
      hour: number | string;
      minute: number | string;
      enabled: boolean;
      created_at: Date | string;
    }>(
      `select id, label, hour, minute, enabled, created_at
       from public.alarms
       where user_id = $1 and enabled = true`,
      [userId],
    );

    const timersResult = await db.query<{
      id: string;
      label: string;
      duration_seconds: number | string;
      ends_at: Date | string;
    }>(
      `select t.id, t.label, t.duration_seconds, t.ends_at
       from public.countdown_timers t
       where t.user_id = $1
         and t.ends_at <= $2
         and not exists (
           select 1 from public.user_notifications n
           where n.user_id = t.user_id
             and n.dedupe_key = 'timer:' || t.id::text
         )
       order by t.ends_at asc
       limit 50`,
      [userId, new Date(nowMs).toISOString()],
    );

    const due = buildDueClockNotifications({
      timeZone,
      nowMs,
      timers: timersResult.rows.map((row) => ({
        id: row.id,
        label: row.label,
        duration_seconds: Number(row.duration_seconds),
        ends_at: toIso(row.ends_at),
      })),
      alarms: alarmsResult.rows.map((row) => ({
        id: row.id,
        label: row.label,
        hour: Number(row.hour),
        minute: Number(row.minute),
        enabled: row.enabled,
        created_at: toIso(row.created_at),
      })),
    });

    let inserted = 0;
    for (const alert of due) {
      const result = await db.query<{ id: string }>(
        `insert into public.user_notifications
           (user_id, kind, title, body, data, dedupe_key)
         values ($1, $2, $3, $4, $5::jsonb, $6)
         on conflict (user_id, dedupe_key) do nothing
         returning id`,
        [
          userId,
          alert.kind,
          alert.title,
          alert.body,
          JSON.stringify(alert.data),
          alert.dedupeKey,
        ],
      );
      if (result.rows.length > 0) inserted += 1;
    }
    return inserted;
  });
}

export async function localListPendingClockAlerts(
  userId: string,
  limit = 5,
): Promise<ClockAlert[]> {
  const safeLimit = Math.max(1, Math.min(20, Math.trunc(limit)));
  return withLocalUser(userId, async (db) => {
    const result = await db.query<NotificationRow>(
      `select id, kind, title, body, data, created_at
       from public.user_notifications
       where user_id = $1
         and read_at is null
         and kind in ('alarm_ring', 'timer_finished')
         and created_at > now() - interval '24 hours'
       order by created_at asc, id asc
       limit $2`,
      [userId, safeLimit],
    );
    return result.rows.map(mapNotificationRow);
  });
}

export async function localDismissClockAlert(
  userId: string,
  alertId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `update public.user_notifications
       set read_at = now()
       where id = $1 and user_id = $2 and read_at is null
       returning id`,
      [alertId, userId],
    );
    return result.rows.length > 0;
  });
}
