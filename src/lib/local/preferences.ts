import "server-only";

import { withLocalUser } from "@/lib/local/db";

export async function localGetUserTimeZone(userId: string): Promise<string | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ time_zone: string }>(
      `select time_zone from public.user_preferences where user_id = $1`,
      [userId],
    );
    return result.rows[0]?.time_zone ?? null;
  });
}

export async function localSaveUserTimeZone(
  userId: string,
  timeZone: string,
): Promise<void> {
  return withLocalUser(userId, async (db) => {
    await db.query(
      `insert into public.user_preferences (user_id, time_zone)
       values ($1, $2)
       on conflict (user_id) do update
       set time_zone = excluded.time_zone`,
      [userId, timeZone],
    );
  });
}
