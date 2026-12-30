import "server-only";

import { withLocalUser } from "@/lib/local/db";
import type { Alarm, AlarmInput } from "@/lib/types";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type AlarmRow = {
  id: string;
  user_id: string;
  label: string;
  hour: number | string;
  minute: number | string;
  enabled: boolean;
  created_at: Date | string;
};

function mapAlarmRow(row: AlarmRow): Alarm {
  return {
    id: row.id,
    user_id: row.user_id,
    label: row.label,
    hour: Number(row.hour),
    minute: Number(row.minute),
    enabled: row.enabled,
    created_at: toIso(row.created_at),
  };
}

const ALARM_COLUMNS = "id, user_id, label, hour, minute, enabled, created_at";

export async function localGetAlarms(userId: string): Promise<Alarm[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<AlarmRow>(
      `select ${ALARM_COLUMNS}
       from public.alarms
       where user_id = $1
       order by hour asc, minute asc, created_at asc`,
      [userId],
    );
    return result.rows.map(mapAlarmRow);
  });
}

export async function localCreateAlarm(
  userId: string,
  input: AlarmInput,
): Promise<Alarm> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<AlarmRow>(
      `insert into public.alarms (user_id, label, hour, minute)
       values ($1, $2, $3, $4)
       returning ${ALARM_COLUMNS}`,
      [userId, input.label, input.hour, input.minute],
    );
    return mapAlarmRow(result.rows[0]);
  });
}

export async function localSetAlarmEnabled(
  userId: string,
  alarmId: string,
  enabled: boolean,
): Promise<Alarm | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<AlarmRow>(
      `update public.alarms
       set enabled = $1
       where id = $2 and user_id = $3
       returning ${ALARM_COLUMNS}`,
      [enabled, alarmId, userId],
    );
    return result.rows[0] ? mapAlarmRow(result.rows[0]) : null;
  });
}

export async function localDeleteAlarm(
  userId: string,
  alarmId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.alarms
       where id = $1 and user_id = $2
       returning id`,
      [alarmId, userId],
    );
    return result.rows.length > 0;
  });
}
