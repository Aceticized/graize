"use server";

import { getAuthContext } from "@/lib/auth";
import {
  getAiKeyStatus,
  removeUserDeepSeekKey,
  saveUserDeepSeekKey,
} from "@/lib/ai-settings";
import {
  friendlyDeepSeekError,
  verifyDeepSeekKey,
} from "@/lib/deepseek";
import {
  getCurioKeyStatus,
  friendlyCurioSearchError,
  removeUserCurioKey,
  saveUserCurioKey,
  verifyCurioSearchKey,
} from "@/lib/curio-search";
import type {
  SaveAiKeyResult,
  SaveCurioKeyResult,
} from "@/lib/form-state";

async function requireUser() {
  const context = await getAuthContext();
  if (!context.userId) return null;
  return { supabase: context.supabase, userId: context.userId };
}

export async function saveDeepSeekKey(rawKey: string): Promise<SaveAiKeyResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "You need to be signed in to save a key." };

  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!key) return { ok: false, error: "Paste your DeepSeek API key first." };
  if (key.length < 20 || key.length > 300 || /\s/.test(key)) {
    return {
      ok: false,
      error: "That doesn't look like a complete DeepSeek API key. Copy it again and paste the whole key.",
    };
  }
  if (!key.startsWith("sk-")) {
    return {
      ok: false,
      error: "DeepSeek API keys usually start with “sk-”. Check that you copied the right value.",
    };
  }

  try {
    await verifyDeepSeekKey(key);
  } catch (error) {
    return { ok: false, error: friendlyDeepSeekError(error) };
  }

  try {
    await saveUserDeepSeekKey(user.supabase, user.userId, key);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "The key couldn't be saved. Please try again.",
    };
  }

  const status = await getAiKeyStatus(user.supabase, user.userId);
  return { ok: true, status };
}

export async function removeDeepSeekKey(): Promise<SaveAiKeyResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "You need to be signed in to remove a key." };

  try {
    await removeUserDeepSeekKey(user.supabase, user.userId);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "The key couldn't be removed. Please try again.",
    };
  }

  const status = await getAiKeyStatus(user.supabase, user.userId);
  return { ok: true, status };
}

export async function saveCurioSearchKey(
  rawKey: string,
): Promise<SaveCurioKeyResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "You need to be signed in to save a key." };

  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!key) {
    return { ok: false, error: "Paste your Tavily API key for CurioSearch first." };
  }
  if (key.length < 20 || key.length > 300 || /\s/.test(key)) {
    return {
      ok: false,
      error:
        "That doesn't look like a complete Tavily API key. Copy it again and paste the whole key.",
    };
  }

  try {
    await verifyCurioSearchKey(key);
  } catch (error) {
    return { ok: false, error: friendlyCurioSearchError(error) };
  }

  try {
    await saveUserCurioKey(user.supabase, user.userId, key);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The CurioSearch key couldn't be saved. Please try again.",
    };
  }

  const status = await getCurioKeyStatus(user.supabase, user.userId);
  return { ok: true, status };
}

export async function removeCurioSearchKey(): Promise<SaveCurioKeyResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "You need to be signed in to remove a key." };

  try {
    await removeUserCurioKey(user.supabase, user.userId);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The CurioSearch key couldn't be removed. Please try again.",
    };
  }

  const status = await getCurioKeyStatus(user.supabase, user.userId);
  return { ok: true, status };
}
