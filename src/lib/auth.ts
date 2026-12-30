import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { isLocalBackend } from "@/lib/backend";
import { getLocalSessionUserId } from "@/lib/local/auth";
import { localGetProfileById } from "@/lib/local/data";
import type { Profile } from "@/lib/types";
import { createClient, type DbClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export type AuthContext = {
  supabase: DbClient | null;
  userId: string | null;
  profile: Profile | null;
};

/**
 * Reads and verifies the current session, then loads the matching profile.
 * Memoised per request so layouts and pages share one lookup.
 *
 * In local mode the session is a signed-in local account cookie backed by the
 * embedded database; otherwise it is a verified Supabase Auth session.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  // Session reads are always request-time; never prerender them at build time.
  await connection();

  if (isLocalBackend()) {
    try {
      const userId = await getLocalSessionUserId();
      if (!userId) {
        return { supabase: null, userId: null, profile: null };
      }

      const profile = await localGetProfileById(userId);
      return { supabase: null, userId, profile };
    } catch (error) {
      console.error("Failed to read local auth context:", error);
      return { supabase: null, userId: null, profile: null };
    }
  }

  if (!hasSupabaseEnv()) {
    return { supabase: null, userId: null, profile: null };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const userId = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;

    if (!userId) {
      return { supabase, userId: null, profile: null };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    return {
      supabase,
      userId,
      profile: (profile as Profile | null) ?? null,
    };
  } catch (error) {
    console.error("Failed to read auth context:", error);
    return { supabase: null, userId: null, profile: null };
  }
});

export async function requireProfile(): Promise<{
  supabase: DbClient | null;
  userId: string;
  profile: Profile;
}> {
  const context = await getAuthContext();

  if (!context.userId) {
    redirect("/login");
  }

  if (!context.profile) {
    // The auth user exists but the profile trigger did not create a row.
    // Signing out and back in will not fix this, so send the user to login
    // with an explanatory flag rather than looping.
    redirect("/login?error=profile");
  }

  return {
    supabase: context.supabase,
    userId: context.userId,
    profile: context.profile,
  };
}

/** Reads the signed-in local account id, redirecting to login when missing. */
export async function requireLocalUserId(): Promise<string> {
  const userId = await getLocalSessionUserId();
  if (!userId) {
    redirect("/login");
  }
  return userId;
}

/**
 * Supabase-only helper for Server Actions. Local actions use
 * requireLocalUserId() before reaching this point.
 */
export async function getActionUser(): Promise<{
  supabase: DbClient;
  userId: string;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;

  if (!userId) {
    redirect("/login");
  }

  return { supabase, userId };
}
