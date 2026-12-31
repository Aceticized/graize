"use server";

import { getAuthContext } from "@/lib/auth";
import { saveUserTimeZone } from "@/lib/user-preferences";

export type SyncTimezoneResult = {
  ok: boolean;
  timeZone?: string;
};

/**
 * Called from the signed-in shell so the server knows the user's timezone even
 * before they save a project. Automatic background triggers use this when the
 * browser tab is closed.
 */
export async function syncClientTimeZone(rawTimeZone: unknown): Promise<SyncTimezoneResult> {
  const context = await getAuthContext();
  if (!context.userId) return { ok: false };
  try {
    const timeZone = await saveUserTimeZone(
      context.supabase,
      context.userId,
      rawTimeZone,
    );
    return timeZone ? { ok: true, timeZone } : { ok: false };
  } catch (error) {
    console.error("syncClientTimeZone failed:", error);
    return { ok: false };
  }
}
