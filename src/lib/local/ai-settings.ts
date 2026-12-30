import "server-only";

import { withLocalUser } from "@/lib/local/db";

export async function localGetDeepSeekKey(userId: string): Promise<string | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ deepseek_api_key: string }>(
      `select deepseek_api_key from public.user_ai_settings where user_id = $1`,
      [userId],
    );
    return result.rows[0]?.deepseek_api_key ?? null;
  });
}

export async function localSaveDeepSeekKey(
  userId: string,
  apiKey: string,
): Promise<void> {
  return withLocalUser(userId, async (db) => {
    await db.query(
      `insert into public.user_ai_settings (user_id, deepseek_api_key, model)
       values ($1, $2, 'deepseek-flash')
       on conflict (user_id) do update
       set deepseek_api_key = excluded.deepseek_api_key,
           model = excluded.model`,
      [userId, apiKey],
    );
  });
}

export async function localRemoveDeepSeekKey(userId: string): Promise<void> {
  return withLocalUser(userId, async (db) => {
    await db.query(`delete from public.user_ai_settings where user_id = $1`, [userId]);
  });
}
