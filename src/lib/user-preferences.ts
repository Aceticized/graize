import "server-only";

import { isLocalBackend } from "@/lib/backend";
import { localSaveUserTimeZone } from "@/lib/local/preferences";
import { validTimeZoneOrNull } from "@/lib/projects/local-time";
import type { DbClient } from "@/lib/supabase/server";

/**
 * Validates and stores the user's current IANA timezone so the server-side
 * scheduler can evaluate clock, alarm, timer, and calendar triggers even when
 * no browser tab is open. Returns the accepted timezone or null if invalid.
 */
export async function saveUserTimeZone(
  supabase: DbClient | null,
  userId: string,
  rawTimeZone: unknown,
): Promise<string | null> {
  const timeZone = validTimeZoneOrNull(rawTimeZone);
  if (!timeZone) return null;

  if (isLocalBackend()) {
    await localSaveUserTimeZone(userId, timeZone);
    return timeZone;
  }

  if (!supabase) return null;
  const { error } = await supabase
    .from("user_preferences")
    .upsert(
      { user_id: userId, time_zone: timeZone },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("Failed to save user timezone:", error);
    return null;
  }
  return timeZone;
}

/** Best-effort variant for actions that should never fail because of this. */
export async function rememberUserTimeZone(
  supabase: DbClient | null,
  userId: string,
  rawTimeZone: unknown,
): Promise<void> {
  try {
    await saveUserTimeZone(supabase, userId, rawTimeZone);
  } catch (error) {
    console.error("Failed to remember user timezone:", error);
  }
}

export function serverDefaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
