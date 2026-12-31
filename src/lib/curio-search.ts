import "server-only";

import { isLocalBackend } from "@/lib/backend";
import {
  localGetCurioKey,
  localRemoveCurioKey,
  localSaveCurioKey,
} from "@/lib/local/curio-settings";
import type { DbClient } from "@/lib/supabase/server";

export const CURIOSEARCH_LABEL = "CurioSearch";
export const CURIOSEARCH_DEFAULT_BASE = "https://api.tavily.com";

export type CurioSearchKeySource = "account" | "server";

export type ResolvedCurioKey = {
  apiKey: string;
  source: CurioSearchKeySource;
};

export type CurioSearchResultItem = {
  title: string;
  url: string;
  content: string;
  score?: number;
};

export type CurioSearchResponse = {
  query: string;
  answer: string | null;
  results: CurioSearchResultItem[];
};

export class CurioSearchError extends Error {
  code: "invalid_key" | "rate_limit" | "network" | "bad_request" | "unknown";
  userMessage: string;

  constructor(
    code: CurioSearchError["code"],
    message: string,
    userMessage: string,
  ) {
    super(message);
    this.name = "CurioSearchError";
    this.code = code;
    this.userMessage = userMessage;
  }
}

function curioBaseUrl(): string {
  const base =
    process.env.CURIOSEARCH_API_BASE?.trim() ||
    process.env.TAVILY_API_BASE?.trim() ||
    CURIOSEARCH_DEFAULT_BASE;
  return base.replace(/\/+$/, "");
}

export function friendlyCurioSearchError(error: unknown): string {
  if (error instanceof CurioSearchError) return error.userMessage;
  return "CurioSearch couldn't reach the research service right now. Please try again.";
}

export function isCurioAuthError(error: unknown): boolean {
  return error instanceof CurioSearchError && error.code === "invalid_key";
}

export async function resolveCurioSearchKey(
  supabase: DbClient | null,
  userId: string,
): Promise<ResolvedCurioKey | null> {
  let accountKey: string | null = null;

  if (isLocalBackend()) {
    accountKey = await localGetCurioKey(userId);
  } else if (supabase) {
    const { data, error } = await supabase
      .from("user_curio_settings")
      .select("tavily_api_key")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("Failed to read CurioSearch settings:", error);
    }
    accountKey =
      typeof (data as { tavily_api_key?: unknown } | null)?.tavily_api_key === "string"
        ? (data as { tavily_api_key: string }).tavily_api_key
        : null;
  }

  if (accountKey?.trim()) {
    return { apiKey: accountKey.trim(), source: "account" };
  }

  const envKey =
    process.env.TAVILY_API_KEY?.trim() ||
    process.env.CURIOSEARCH_API_KEY?.trim();
  if (envKey) {
    return { apiKey: envKey, source: "server" };
  }

  return null;
}

export async function getCurioKeyStatus(
  supabase: DbClient | null,
  userId: string,
): Promise<import("@/lib/form-state").CurioKeyStatus> {
  const resolved = await resolveCurioSearchKey(supabase, userId);
  if (!resolved) {
    return {
      configured: false,
      source: null,
      keyHint: null,
      providerLabel: CURIOSEARCH_LABEL,
    };
  }
  return {
    configured: true,
    source: resolved.source,
    keyHint:
      resolved.source === "account"
        ? `••••${resolved.apiKey.slice(-4)}`
        : "using server key",
    providerLabel: CURIOSEARCH_LABEL,
  };
}

export async function saveUserCurioKey(
  supabase: DbClient | null,
  userId: string,
  apiKey: string,
): Promise<void> {
  if (isLocalBackend()) {
    await localSaveCurioKey(userId, apiKey);
    return;
  }
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("user_curio_settings")
    .upsert({ user_id: userId, tavily_api_key: apiKey }, { onConflict: "user_id" });
  if (error) {
    console.error("Failed to save CurioSearch settings:", error);
    throw new Error("The CurioSearch key couldn't be saved. Please try again.");
  }
}

export async function removeUserCurioKey(
  supabase: DbClient | null,
  userId: string,
): Promise<void> {
  if (isLocalBackend()) {
    await localRemoveCurioKey(userId);
    return;
  }
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("user_curio_settings")
    .delete()
    .eq("user_id", userId);
  if (error) {
    console.error("Failed to remove CurioSearch settings:", error);
    throw new Error("The CurioSearch key couldn't be removed. Please try again.");
  }
}

function cleanResults(raw: unknown): CurioSearchResultItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CurioSearchResultItem[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim() : "";
    const url = typeof row.url === "string" ? row.url.trim() : "";
    const content =
      typeof row.content === "string"
        ? row.content.trim()
        : typeof row.snippet === "string"
          ? row.snippet.trim()
          : "";
    if (!title && !url && !content) continue;
    items.push({
      title: title || url || "Result",
      url,
      content: content.slice(0, 1200),
      ...(typeof row.score === "number" ? { score: row.score } : {}),
    });
  }
  return items;
}

export async function curioSearch(input: {
  apiKey: string;
  query: string;
  maxResults?: number;
  searchDepth?: "basic" | "advanced";
  includeAnswer?: boolean;
  timeoutMs?: number;
}): Promise<CurioSearchResponse> {
  const query = input.query.trim();
  if (!query) {
    throw new CurioSearchError(
      "bad_request",
      "CurioSearch query is empty.",
      "Tell CurioSearch what to search for.",
    );
  }
  const maxResults = Math.max(
    1,
    Math.min(8, Math.trunc(input.maxResults ?? 5)),
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 45_000);

  try {
    const response = await fetch(`${curioBaseUrl()}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        query,
        topic: "general",
        search_depth: input.searchDepth ?? "basic",
        max_results: maxResults,
        include_answer: input.includeAnswer ?? true,
        include_raw_content: false,
        include_images: false,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const snippet = text.slice(0, 400);
      if (response.status === 401 || response.status === 403) {
        throw new CurioSearchError(
          "invalid_key",
          `CurioSearch auth failed (${response.status}): ${snippet}`,
          "CurioSearch didn't accept that API key. Check that you pasted the right Tavily key.",
        );
      }
      if (response.status === 429) {
        throw new CurioSearchError(
          "rate_limit",
          `CurioSearch rate limited (429): ${snippet}`,
          "CurioSearch is getting too many searches right now. Wait a moment and try again.",
        );
      }
      if (response.status === 400 || response.status === 422) {
        throw new CurioSearchError(
          "bad_request",
          `CurioSearch rejected the request (${response.status}): ${snippet}`,
          "CurioSearch couldn't understand that search. Try rephrasing it.",
        );
      }
      throw new CurioSearchError(
        "unknown",
        `CurioSearch failed (${response.status}): ${snippet}`,
        "CurioSearch had a problem with that search. Please try again.",
      );
    }

    const data = (await response.json()) as Record<string, unknown>;
    const answer =
      typeof data.answer === "string" && data.answer.trim()
        ? data.answer.trim()
        : typeof data.content === "string" && data.content.trim()
          ? data.content.trim()
          : null;
    const results = cleanResults(data.results);
    if (answer && results.length === 0) {
      // Some compatible/mock responses return only an answer.
    }
    return {
      query: typeof data.query === "string" && data.query.trim() ? data.query : query,
      answer: answer ? answer.slice(0, 4000) : null,
      results,
    };
  } catch (error) {
    if (error instanceof CurioSearchError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new CurioSearchError(
        "network",
        "CurioSearch request timed out.",
        "CurioSearch took too long to answer. Please try again.",
      );
    }
    throw new CurioSearchError(
      "network",
      error instanceof Error ? error.message : "CurioSearch network error.",
      "CurioSearch couldn't connect right now. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timeout);
  }
}

/** Verifies a Tavily key by running a tiny real search. */
export async function verifyCurioSearchKey(apiKey: string): Promise<void> {
  await curioSearch({
    apiKey,
    query: "Graize CurioSearch connection check",
    maxResults: 1,
    searchDepth: "basic",
    includeAnswer: false,
    timeoutMs: 20_000,
  });
}
