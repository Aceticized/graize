/**
 * Shared trigger-spec format produced by the LLM trigger parser.
 *
 * The Start when text is free-form ("the clock strikes midnight", "a
 * 2-minute alarm goes off", "a person whose name starts with A messages me").
 * DeepSeek turns it into one of these structured specs, which the heartbeat
 * engine can check against real events in Graize.
 */

export const TRIGGER_KINDS = [
  "manual",
  "clock_time",
  "alarm_ring",
  "timer_finished",
  "direct_message",
  "project_message",
  "calendar_event_start",
  "task_due",
  "unknown",
] as const;

export type TriggerKind = (typeof TRIGGER_KINDS)[number];

export type TriggerSource = "any" | "owner" | "agent";

export type TriggerSpec = {
  kind: TriggerKind;
  /** Short plain-English explanation shown in the editor and sent to the agent. */
  description: string;
  /** HH:MM in 24-hour local time (clock_time, alarm_ring). */
  time: string | null;
  /** YYYY-MM-DD for a one-time clock trigger. */
  date: string | null;
  /** 0 = Sunday … 6 = Saturday. Null/empty means every day. */
  daysOfWeek: number[] | null;
  /** Exact countdown duration in seconds (timer_finished). */
  durationSeconds: number | null;
  /** Case-insensitive prefix of the sender's display name. */
  senderPrefix: string | null;
  /** Sender display name (full name or first name). */
  senderName: string | null;
  /** Sender username, without @. */
  senderUsername: string | null;
  /** Case-insensitive text that must appear in the message. */
  contentContains: string | null;
  /** Case-insensitive text in a Calendar item title. */
  titleContains: string | null;
  /** Case-insensitive text in an alarm label. */
  alarmLabelContains: string | null;
  /** Who must have sent a project-chat message (project_message only). */
  source: TriggerSource | null;
};

export type TriggerParseStatus = "ok" | "needs_key" | "error";

export type TriggerParse = {
  hash: string;
  spec: TriggerSpec;
  status: TriggerParseStatus;
  error?: string;
  parsedAt: string | null;
};

export type TriggerSpecMap = Record<string, TriggerParse>;

export type TriggerCursor = {
  /** Bigint id watermark for incoming DMs. */
  lastDirectMessageId?: number;
  /** Bigint id watermark for project chat messages. */
  lastProjectMessageId?: number;
  /** ISO time watermark for countdown timers. */
  lastTimerCheckAt?: string;
  /** ISO time watermark for Calendar event/task starts. */
  lastCalendarCheckAt?: string;
  /** YYYY-MM-DDTHH:MM that last fired a clock trigger. */
  lastClockKey?: string;
  /** YYYY-MM-DD that last fired an alarm trigger. */
  lastAlarmDay?: string;
  /** ISO time of the last check. */
  lastCheckedAt?: string;
};

export type TriggerStateMap = Record<string, TriggerCursor>;

export const TRIGGER_KIND_LABELS: Record<TriggerKind, string> = {
  manual: "When you press Run",
  clock_time: "Clock time",
  alarm_ring: "Alarm goes off",
  timer_finished: "Timer finishes",
  direct_message: "Direct message arrives",
  project_message: "Project chat message",
  calendar_event_start: "Calendar event starts",
  task_due: "To-do is due",
  unknown: "Unclear trigger",
};

// Bump this when parser semantics change so previously stored trigger specs
// are treated as stale and are re-read automatically by the server scheduler.
const TRIGGER_PARSER_REVISION = "direct-message-vs-project-chat-v2";

export function hashTriggerText(text: string): string {
  const normalized = `${text.trim().toLowerCase()}\n::${TRIGGER_PARSER_REVISION}`;
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function emptyTriggerSpec(): TriggerSpec {
  return {
    kind: "unknown",
    description: "The AI hasn't read this trigger yet.",
    time: null,
    date: null,
    daysOfWeek: null,
    durationSeconds: null,
    senderPrefix: null,
    senderName: null,
    senderUsername: null,
    contentContains: null,
    titleContains: null,
    alarmLabelContains: null,
    source: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function cleanInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Math.trunc(Number(value));
  }
  return null;
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function describeTriggerSpec(spec: TriggerSpec): string {
  const senderBits: string[] = [];
  if (spec.senderPrefix) senderBits.push(`name starts with “${spec.senderPrefix}”`);
  if (spec.senderName) senderBits.push(`named ${spec.senderName}`);
  if (spec.senderUsername) senderBits.push(`username @${spec.senderUsername}`);
  if (spec.contentContains) senderBits.push(`says “${spec.contentContains}”`);

  switch (spec.kind) {
    case "manual":
      return "Starts when you press Run.";
    case "clock_time": {
      const days =
        spec.daysOfWeek && spec.daysOfWeek.length > 0
          ? ` on ${spec.daysOfWeek.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}`
          : "";
      const date = spec.date ? ` on ${spec.date}` : "";
      return `Starts every day${days}${date} when the local clock reaches ${spec.time ?? "the chosen time"} (24-hour time).`;
    }
    case "alarm_ring":
      return `Starts when one of your alarms goes off${
        spec.time ? ` at ${spec.time}` : ""
      }${spec.alarmLabelContains ? ` (label contains “${spec.alarmLabelContains}”)` : ""}.`;
    case "timer_finished":
      return `Starts when ${
        spec.durationSeconds
          ? `a ${formatDurationWords(spec.durationSeconds)} countdown timer`
          : "any countdown timer"
      } finishes.`;
    case "direct_message":
      return `Starts when you receive a private DM${
        senderBits.length > 0 ? ` from someone whose ${senderBits.join(" and ")}` : ""
      }.`;
    case "project_message":
      return `Starts when a message appears in the project group chat${
        spec.source === "agent"
          ? " from another agent"
          : spec.source === "owner"
            ? " from you"
            : ""
      }${senderBits.length > 0 ? ` (${senderBits.join(", ")})` : ""}.`;
    case "calendar_event_start":
      return `Starts when a Calendar event begins${
        spec.titleContains ? ` (title contains “${spec.titleContains}”)` : ""
      }.`;
    case "task_due":
      return `Starts when a Calendar to-do is due${
        spec.titleContains ? ` (title contains “${spec.titleContains}”)` : ""
      }.`;
    case "unknown":
      return "The AI couldn't tell what event should start this agent. Try naming a clock time, alarm, timer, calendar event, or message.";
  }
}

export function formatDurationWords(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const parts: string[] = [];
  if (hours) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
  if (secs || parts.length === 0) parts.push(`${secs} second${secs === 1 ? "" : "s"}`);
  return parts.join(" ");
}

/** Defensive normalizer for whatever the LLM trigger parser returns. */
export function normalizeTriggerSpec(raw: unknown): TriggerSpec {
  const base = emptyTriggerSpec();
  if (!isRecord(raw)) return base;

  const kind =
    typeof raw.kind === "string" && (TRIGGER_KINDS as readonly string[]).includes(raw.kind)
      ? (raw.kind as TriggerKind)
      : "unknown";

  const description =
    cleanString(raw.description, 300) ??
    (kind === "unknown" ? base.description : TRIGGER_KIND_LABELS[kind]);

  let time = cleanString(raw.time, 5);
  if (time && !TIME_REGEX.test(time)) time = null;

  let date = cleanString(raw.date, 10);
  if (date && !DATE_REGEX.test(date)) date = null;

  let daysOfWeek: number[] | null = null;
  if (Array.isArray(raw.daysOfWeek)) {
    const days = new Set<number>();
    for (const item of raw.daysOfWeek) {
      const day = cleanInt(item);
      if (day !== null && day >= 0 && day <= 6) days.add(day);
    }
    if (days.size > 0) daysOfWeek = [...days].sort((a, b) => a - b);
  }

  let durationSeconds = cleanInt(raw.durationSeconds);
  if (
    durationSeconds !== null &&
    (durationSeconds < 1 || durationSeconds > 86400)
  ) {
    durationSeconds = null;
  }

  let senderPrefix = cleanString(raw.senderPrefix, 24);
  if (senderPrefix) {
    // Keep the leading letters/digits/emoji letter itself; strip quotes and @.
    senderPrefix = senderPrefix.replace(/^[@'"]+|['"]+$/g, "").trim() || null;
  }

  let source: TriggerSource | null = null;
  if (raw.source === "any" || raw.source === "owner" || raw.source === "agent") {
    source = raw.source;
  }

  const spec: TriggerSpec = {
    kind,
    description,
    time,
    date,
    daysOfWeek,
    durationSeconds,
    senderPrefix,
    senderName: cleanString(raw.senderName, 80)?.replace(/^@/, "") ?? null,
    senderUsername: cleanString(raw.senderUsername, 40)?.replace(/^@/, "").toLowerCase() ?? null,
    contentContains: cleanString(raw.contentContains, 200),
    titleContains: cleanString(raw.titleContains, 120),
    alarmLabelContains: cleanString(raw.alarmLabelContains, 80),
    source: kind === "project_message" ? source : null,
  };

  // If the parser supplied a kind but forgot its key field, make the fallback
  // description honest instead of showing an unusable trigger.
  if (spec.kind === "clock_time" && !spec.time) {
    return {
      ...spec,
      kind: "unknown",
      description:
        spec.description ||
        "The AI didn't find a clock time. Try typing a time like 7:30 AM or midnight.",
    };
  }

  return spec;
}

export function parseTriggerMap(value: unknown): TriggerSpecMap {
  if (!isRecord(value)) return {};
  const result: TriggerSpecMap = {};
  for (const [key, item] of Object.entries(value)) {
    if (!isRecord(item)) continue;
    const spec = normalizeTriggerSpec(item.spec);
    const status: TriggerParseStatus =
      item.status === "ok" || item.status === "needs_key" || item.status === "error"
        ? item.status
        : "error";
    result[key] = {
      hash: typeof item.hash === "string" ? item.hash : "",
      spec,
      status,
      ...(typeof item.error === "string" && item.error ? { error: item.error.slice(0, 300) } : {}),
      parsedAt: typeof item.parsedAt === "string" ? item.parsedAt : null,
    };
  }
  return result;
}

export function parseTriggerStateMap(value: unknown): TriggerStateMap {
  if (!isRecord(value)) return {};
  const result: TriggerStateMap = {};
  for (const [key, item] of Object.entries(value)) {
    if (!isRecord(item)) continue;
    result[key] = item as TriggerCursor;
  }
  return result;
}
