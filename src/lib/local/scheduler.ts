import "server-only";

import { withLocalAdmin } from "@/lib/local/db";

export type LocalSchedulerUser = {
  id: string;
  name: string;
  apiKey: string | null;
  timeZone: string | null;
};

/**
 * Lists every account the scheduler should inspect. Remote-style timers and
 * notifications can exist for users without projects, so all profiles are
 * included; small local deployments make this cheap.
 */
export async function localListSchedulerUsers(): Promise<LocalSchedulerUser[]> {
  return withLocalAdmin(async (db) => {
    const result = await db.query<{
      id: string;
      name: string;
      deepseek_api_key: string | null;
      time_zone: string | null;
    }>(
      `select p.id, p.name,
              s.deepseek_api_key,
              pref.time_zone
       from public.profiles p
       left join public.user_ai_settings s on s.user_id = p.id
       left join public.user_preferences pref on pref.user_id = p.id
       order by p.created_at asc
       limit 1000`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      apiKey: row.deepseek_api_key,
      timeZone: row.time_zone,
    }));
  });
}
