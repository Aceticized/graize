import "server-only";

import { withLocalUser } from "@/lib/local/db";

export async function localGetCurioKey(userId: string): Promise<string | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ tavily_api_key: string }>(
      `select tavily_api_key from public.user_curio_settings where user_id = $1`,
      [userId],
    );
    return result.rows[0]?.tavily_api_key ?? null;
  });
}

export async function localSaveCurioKey(
  userId: string,
  apiKey: string,
): Promise<void> {
  return withLocalUser(userId, async (db) => {
    await db.query(
      `insert into public.user_curio_settings (user_id, tavily_api_key)
       values ($1, $2)
       on conflict (user_id) do update
       set tavily_api_key = excluded.tavily_api_key`,
      [userId, apiKey],
    );
  });
}

export async function localRemoveCurioKey(userId: string): Promise<void> {
  return withLocalUser(userId, async (db) => {
    await db.query(`delete from public.user_curio_settings where user_id = $1`, [
      userId,
    ]);
  });
}
