import { hasSupabaseEnv } from "@/lib/supabase/env";

export type BackendKind = "local" | "supabase";

/**
 * Chooses the data backend for this run.
 *
 * - `DATA_BACKEND=local` forces the embedded local database.
 * - `DATA_BACKEND=supabase` forces Supabase (and requires its env keys).
 * - Otherwise Supabase is used when its URL + key are configured, and the
 *   zero-setup embedded local backend is used when they are not.
 */
export function getBackendKind(): BackendKind {
  const configured = process.env.DATA_BACKEND?.trim().toLowerCase();

  if (configured === "local") return "local";
  if (configured === "supabase") return "supabase";
  return hasSupabaseEnv() ? "supabase" : "local";
}

export function isLocalBackend(): boolean {
  return getBackendKind() === "local";
}
