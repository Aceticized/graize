import { createBrowserClient } from "@supabase/ssr";

import { getSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

export function createClient() {
  const env = getSupabaseEnv();
  if (!env) {
    throw new Error(SUPABASE_SETUP_MESSAGE);
  }

  return createBrowserClient(env.url, env.key);
}
