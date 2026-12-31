import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Optional privileged Supabase client used only by the server-side background
 * scheduler. It is never sent to the browser and is only created when
 * SUPABASE_SERVICE_ROLE_KEY is configured in the server environment.
 */
export function getSupabaseServiceClient() {
  const env = getSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!env || !serviceKey) return null;

  return createClient(env.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
