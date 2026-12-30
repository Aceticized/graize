import "server-only";

import {
  DEEPSEEK_MODEL,
  DEEPSEEK_MODEL_LABEL,
} from "@/lib/deepseek";
import { isLocalBackend } from "@/lib/backend";
import type { AiKeyStatus } from "@/lib/form-state";
import {
  localGetDeepSeekKey,
  localRemoveDeepSeekKey,
  localSaveDeepSeekKey,
} from "@/lib/local/ai-settings";
import type { DbClient } from "@/lib/supabase/server";

export type AiKeySource = "account" | "server";

export type ResolvedDeepSeekKey = {
  apiKey: string;
  source: AiKeySource;
};

export async function resolveDeepSeekKey(
  supabase: DbClient | null,
  userId: string,
): Promise<ResolvedDeepSeekKey | null> {
  let accountKey: string | null = null;

  if (isLocalBackend()) {
    accountKey = await localGetDeepSeekKey(userId);
  } else if (supabase) {
    const { data, error } = await supabase
      .from("user_ai_settings")
      .select("deepseek_api_key")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("Failed to read AI settings:", error);
    }
    accountKey =
      typeof (data as { deepseek_api_key?: unknown } | null)?.deepseek_api_key === "string"
        ? (data as { deepseek_api_key: string }).deepseek_api_key
        : null;
  }

  if (accountKey?.trim()) {
    return { apiKey: accountKey.trim(), source: "account" };
  }

  const envKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (envKey) {
    return { apiKey: envKey, source: "server" };
  }

  return null;
}

export async function getAiKeyStatus(
  supabase: DbClient | null,
  userId: string,
): Promise<AiKeyStatus> {
  const resolved = await resolveDeepSeekKey(supabase, userId);
  if (!resolved) {
    return {
      configured: false,
      source: null,
      keyHint: null,
      modelLabel: DEEPSEEK_MODEL_LABEL,
    };
  }

  return {
    configured: true,
    source: resolved.source,
    keyHint:
      resolved.source === "account"
        ? `••••${resolved.apiKey.slice(-4)}`
        : "using server key",
    modelLabel: DEEPSEEK_MODEL_LABEL,
  };
}

export async function saveUserDeepSeekKey(
  supabase: DbClient | null,
  userId: string,
  apiKey: string,
): Promise<void> {
  if (isLocalBackend()) {
    await localSaveDeepSeekKey(userId, apiKey);
    return;
  }
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("user_ai_settings").upsert(
    {
      user_id: userId,
      deepseek_api_key: apiKey,
      model: DEEPSEEK_MODEL,
    },
    { onConflict: "user_id" },
  );
  if (error) {
    console.error("Failed to save AI settings:", error);
    throw new Error("The key couldn't be saved. Please try again.");
  }
}

export async function removeUserDeepSeekKey(
  supabase: DbClient | null,
  userId: string,
): Promise<void> {
  if (isLocalBackend()) {
    await localRemoveDeepSeekKey(userId);
    return;
  }
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("user_ai_settings")
    .delete()
    .eq("user_id", userId);
  if (error) {
    console.error("Failed to remove AI settings:", error);
    throw new Error("The key couldn't be removed. Please try again.");
  }
}
