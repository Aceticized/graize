import "server-only";

/**
 * Tiny DeepSeek Chat Completions client (OpenAI-compatible).
 * Uses the `deepseek-flash` model id, which DeepSeek documents as
 * DeepSeek-V4.1-Flash-1214. Thinking mode is disabled for predictable,
 * low-latency classroom runs and to allow forced/named tool calls.
 */

export const DEEPSEEK_MODEL = "deepseek-flash";
export const DEEPSEEK_MODEL_LABEL = "DeepSeek V4.1 Flash";
const DEFAULT_BASE_URL = "https://api.deepseek.com";

export type DeepSeekToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type DeepSeekToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type DeepSeekMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: DeepSeekToolCall[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

export type DeepSeekResponseMessage = {
  role: "assistant";
  content: string | null;
  tool_calls?: DeepSeekToolCall[];
  /** Present on the object returned by callDeepSeek (e.g. "stop", "tool_calls", "length"). */
  finish_reason?: string | null;
};

export type DeepSeekToolChoice =
  | "auto"
  | "none"
  | "required"
  | { type: "function"; function: { name: string } };

export class DeepSeekError extends Error {
  readonly status: number | null;
  readonly userMessage: string;
  readonly kind:
    | "auth"
    | "balance"
    | "rate_limit"
    | "network"
    | "server"
    | "bad_response"
    | "bad_request";

  constructor(
    message: string,
    options: {
      status?: number | null;
      userMessage: string;
      kind: DeepSeekError["kind"];
    },
  ) {
    super(message);
    this.name = "DeepSeekError";
    this.status = options.status ?? null;
    this.userMessage = options.userMessage;
    this.kind = options.kind;
  }
}

function getBaseUrl(): string {
  const override = process.env.DEEPSEEK_API_BASE?.trim();
  return (override || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function getModel(): string {
  return process.env.DEEPSEEK_MODEL?.trim() || DEEPSEEK_MODEL;
}

function errorFromResponse(status: number, bodyText: string): DeepSeekError {
  let apiMessage = "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; code?: string; type?: string };
      message?: string;
    };
    apiMessage = parsed.error?.message ?? parsed.message ?? "";
  } catch {
    apiMessage = bodyText.slice(0, 300);
  }

  const raw = `DeepSeek API error ${status}${apiMessage ? `: ${apiMessage}` : ""}`;

  if (status === 401 || status === 403) {
    return new DeepSeekError(raw, {
      status,
      kind: "auth",
      userMessage:
        "DeepSeek didn't accept that API key. Check the key in AI settings and try again.",
    });
  }
  if (status === 402) {
    return new DeepSeekError(raw, {
      status,
      kind: "balance",
      userMessage:
        "DeepSeek says this API key is out of credit. Add credit to your DeepSeek account or use a different key.",
    });
  }
  if (status === 429) {
    return new DeepSeekError(raw, {
      status,
      kind: "rate_limit",
      userMessage:
        "DeepSeek is getting too many requests right now. Wait a moment and try again.",
    });
  }
  if (status >= 500) {
    return new DeepSeekError(raw, {
      status,
      kind: "server",
      userMessage: "DeepSeek is having trouble right now. Please try again in a moment.",
    });
  }
  return new DeepSeekError(raw, {
    status,
    kind: "bad_request",
    userMessage:
      "DeepSeek couldn't understand that request. Try simplifying the trigger or goal, then save again.",
  });
}

export async function callDeepSeek(input: {
  apiKey: string;
  messages: DeepSeekMessage[];
  tools?: DeepSeekToolDef[];
  toolChoice?: DeepSeekToolChoice;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<DeepSeekResponseMessage> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 60_000);

  const body: Record<string, unknown> = {
    model: getModel(),
    messages: input.messages,
    thinking: { type: "disabled" },
    stream: false,
  };
  if (input.tools && input.tools.length > 0) {
    body.tools = input.tools;
    body.tool_choice = input.toolChoice ?? "auto";
  }
  if (typeof input.maxTokens === "number") body.max_tokens = input.maxTokens;
  if (typeof input.temperature === "number") body.temperature = input.temperature;

  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    throw new DeepSeekError(
      aborted ? "DeepSeek request timed out" : `DeepSeek request failed: ${String(error)}`,
      {
        kind: "network",
        userMessage: aborted
          ? "DeepSeek took too long to answer. Please try again."
          : "Couldn't reach DeepSeek. Check your internet connection and try again.",
      },
    );
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  if (!response.ok) {
    throw errorFromResponse(response.status, text);
  }

  let data: {
    choices?: Array<{ message?: DeepSeekResponseMessage; finish_reason?: string | null }>;
  };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    throw new DeepSeekError("DeepSeek returned invalid JSON", {
      status: response.status,
      kind: "bad_response",
      userMessage: "DeepSeek sent an unexpected answer. Please try again.",
    });
  }

  const choice = data.choices?.[0];
  const message = choice?.message;
  if (!message) {
    throw new DeepSeekError("DeepSeek returned no message", {
      status: response.status,
      kind: "bad_response",
      userMessage: "DeepSeek sent an empty answer. Please try again.",
    });
  }

  return {
    ...message,
    finish_reason: choice?.finish_reason ?? null,
  };
}

/** Cheap request used when saving an API key so obvious mistakes show up right away. */
export async function verifyDeepSeekKey(apiKey: string): Promise<void> {
  await callDeepSeek({
    apiKey,
    messages: [
      { role: "system", content: "You are a connection check. Reply with OK." },
      { role: "user", content: "Reply with OK." },
    ],
    maxTokens: 4,
    temperature: 0,
    timeoutMs: 25_000,
  });
}

export function isDeepSeekAuthError(error: unknown): boolean {
  return error instanceof DeepSeekError && error.kind === "auth";
}

export function friendlyDeepSeekError(error: unknown): string {
  if (error instanceof DeepSeekError) return error.userMessage;
  return "The AI helper couldn't answer right now. Please try again.";
}

/** Exposed for the helper prompt and tests; reads the configured model id. */
export function deepSeekModelId(): string {
  return getModel();
}
