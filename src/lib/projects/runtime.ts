import "server-only";

import {
  callDeepSeek,
  DeepSeekError,
  type DeepSeekMessage,
  type DeepSeekToolDef,
  type DeepSeekToolCall,
} from "@/lib/deepseek";
import {
  createBlockId,
  describeCondition,
  enabledToolsForStart,
  hasRunAiBlock,
  REPORTERS,
  toolLabelList,
  TOOL_KEYS,
  type AgentScripts,
  type Condition,
  type MascotId,
  type StackBlock,
  type StartWhenBlock,
  type ToolKey,
} from "@/lib/projects/blocks";
import {
  AgentActionError,
  AgentToolbox,
} from "@/lib/projects/agent-toolbox";
import {
  formatInTimeZone,
  formatTimeOnly,
  getLocalTimeParts,
} from "@/lib/projects/local-time";
import type {
  AgentRunSummary,
  ProjectRunMode,
  ProjectRunRecord,
  ProjectRunResult,
  RunEvent,
  RunEventKind,
  RunEventStatus,
} from "@/lib/projects/run-types";
import type { TriggerSpec } from "@/lib/projects/triggers";
import type { DbClient } from "@/lib/supabase/server";
import type { Classmate } from "@/lib/types";

const MAX_TURNS = 10;
const MAX_TOOL_CALLS = 28;
const MAX_AI_CALLS_PER_RUN = 4;
const MAX_TOTAL_TOOL_CALLS_PER_RUN = 60;
const MAX_HARNESS_STEPS = 240;
const MAX_FOREVER_TURNS = 12;
const MAX_REPEAT_UNTIL_TURNS = 50;
const MAX_TOOL_OUTPUT_CHARS = 14_000;
// Long Markdown notes and research summaries are generated inside tool-call
// arguments. A small output cap truncates that JSON mid-string, which used to
// surface as "Tool arguments weren't valid JSON." and burn through the turn
// budget on retries.
const MAX_AI_OUTPUT_TOKENS = 4096;

// ============================================================
// Tool definitions exposed to DeepSeek
// ============================================================

function str(description: string): { type: "string"; description: string } {
  return { type: "string", description };
}

function optStr(description: string): { type: "string"; description: string } {
  return { type: "string", description };
}

const CORE_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "project_chat_read",
      description:
        "Read recent messages in this project's group chat, which contains the owner, you, and all other agents in the project. Always available.",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "integer", description: "How many recent messages to read (1-40)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "project_chat_send",
      description:
        "Send a real message to this project's group chat under your agent name. This is your only voice: there is no 'say' action. Use it to update the owner, ask questions, coordinate with other agents, or share results. Markdown is allowed.",
      parameters: {
        type: "object",
        properties: {
          message: str("The message to post in the project group chat (1-2000 characters)."),
        },
        required: ["message"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish_task",
      description:
        "Finish this run. Call with goal_reached true when the Stop when goal is complete, or false if you are blocked and could not complete it. Give a short summary of what happened.",
      parameters: {
        type: "object",
        properties: {
          goal_reached: { type: "boolean", description: "True if the Stop when goal is satisfied." },
          summary: str("A short explanation of what you did or why you stopped."),
        },
        required: ["goal_reached", "summary"],
      },
    },
  },
];

const CALENDAR_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "calendar_list",
      description:
        "List the owner's Calendar events and to-dos, sorted by start/due time. Optionally filter by ISO date range.",
      parameters: {
        type: "object",
        properties: {
          start_after: optStr("Only items starting/due at or after this ISO 8601 date-time."),
          end_before: optStr("Only items starting/due at or before this ISO 8601 date-time."),
          include_completed: { type: "boolean", description: "Include completed to-dos (default true)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calendar_create_event",
      description:
        "Add a real event to the owner's Calendar. Use ISO 8601 date-times with the local timezone offset from the current local context.",
      parameters: {
        type: "object",
        properties: {
          title: str("Event title (1-120 characters)."),
          start: str("Start date-time as ISO 8601 with offset, e.g. 2026-12-31T16:00:00-05:00."),
          end: optStr("Optional end date-time as ISO 8601 with offset."),
          description: optStr("Optional details shown on the event."),
          all_day: { type: "boolean", description: "True for an all-day event." },
        },
        required: ["title", "start"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calendar_create_todo",
      description:
        "Add a real to-do (task) to the owner's Calendar with a due date-time.",
      parameters: {
        type: "object",
        properties: {
          title: str("To-do title (1-120 characters)."),
          due: str("Due date-time as ISO 8601 with offset."),
          description: optStr("Optional details."),
        },
        required: ["title", "due"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calendar_complete_todo",
      description: "Tick off an unfinished Calendar to-do by its exact title or id.",
      parameters: {
        type: "object",
        properties: {
          title: optStr("Exact to-do title (case-insensitive)."),
          id: optStr("To-do id from calendar_list."),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calendar_delete_item",
      description: "Remove a Calendar event or to-do by its exact title or id.",
      parameters: {
        type: "object",
        properties: {
          title: optStr("Exact item title (case-insensitive)."),
          id: optStr("Calendar item id from calendar_list."),
        },
      },
    },
  },
];

const CLOCK_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "clock_get_now",
      description:
        "Get the owner's current local date, time, weekday, ISO time with timezone offset, and timezone.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_set_alarm",
      description:
        "Create a real daily alarm in the owner's Time tool. time must be 24-hour HH:MM local time.",
      parameters: {
        type: "object",
        properties: {
          label: str("What the alarm is for, e.g. 'Homework time'."),
          time: str("24-hour local time HH:MM, e.g. 07:30 or 16:00."),
        },
        required: ["label", "time"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_list_alarms",
      description: "List the owner's daily alarms.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_delete_alarm",
      description: "Delete an alarm by id, label, or 24-hour HH:MM time.",
      parameters: {
        type: "object",
        properties: {
          id: optStr("Alarm id from clock_list_alarms."),
          label: optStr("Alarm label (case-insensitive exact match)."),
          time: optStr("24-hour HH:MM."),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_start_timer",
      description:
        "Start a real countdown timer for the owner. It appears in the Time tool and can make timer_finished triggers fire when it ends. duration_seconds is a whole number from 1 to 86400 (e.g. 2 minutes = 120).",
      parameters: {
        type: "object",
        properties: {
          label: str("Timer name, e.g. '2-minute focus timer'."),
          duration_seconds: { type: "integer", description: "Whole seconds, 1-86400." },
        },
        required: ["label", "duration_seconds"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_list_timers",
      description: "List the owner's timers (active and recent), including remaining seconds.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_cancel_timer",
      description: "Cancel/remove a timer by id or active label.",
      parameters: {
        type: "object",
        properties: {
          id: optStr("Timer id from clock_list_timers."),
          label: optStr("Active timer label (case-insensitive)."),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "clock_stopwatch",
      description:
        "Start, stop, reset, or read a real saved stopwatch. Labels are case-insensitive; starting a new label creates it. Returns elapsed time in milliseconds and a readable duration.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["start", "stop", "reset", "read"] },
          label: str("Stopwatch label, e.g. 'Reading stopwatch'."),
        },
        required: ["action", "label"],
      },
    },
  },
];

const NOTES_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "notes_list",
      description:
        "List the owner's notes with title, id, updated time, and a short preview. Optionally search titles and Markdown content.",
      parameters: {
        type: "object",
        properties: {
          query: optStr("Optional words to search for in titles and content."),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes_read",
      description: "Read the full Markdown content of one note by exact title or id.",
      parameters: {
        type: "object",
        properties: { title_or_id: str("Note title (case-insensitive) or id.") },
        required: ["title_or_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes_create",
      description:
        "Create a real note in the owner's Notes tool. Content is Markdown and renders with headings, bold, italic, lists, checkboxes, quotes, tables, links, and code blocks. Fails if a note with the same title already exists. Keep each call to roughly 4,000 characters or fewer; for a long note, create a concise first section and add the rest with notes_append so the tool arguments are never cut off.",
      parameters: {
        type: "object",
        properties: {
          title: str("Note title (1-120 characters)."),
          content: str("Full Markdown content of the note (1-50000 characters)."),
        },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes_update",
      description:
        "Replace the full Markdown content of an existing note (and optionally rename it). Keep each call to roughly 4,000 characters or fewer; for a long rewrite, update with the first section and add the rest with notes_append.",
      parameters: {
        type: "object",
        properties: {
          title_or_id: str("Current note title (case-insensitive) or id."),
          content: str("New full Markdown content."),
          new_title: optStr("Optional new title."),
        },
        required: ["title_or_id", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes_append",
      description:
        "Add Markdown content to the end of an existing note. Creates the note if it does not exist yet.",
      parameters: {
        type: "object",
        properties: {
          title_or_id: str("Note title (case-insensitive) or id."),
          content: str("Markdown to add to the end."),
        },
        required: ["title_or_id", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notes_delete",
      description: "Delete a note by exact title or id.",
      parameters: {
        type: "object",
        properties: { title_or_id: str("Note title (case-insensitive) or id.") },
        required: ["title_or_id"],
      },
    },
  },
];

const MESSAGE_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "messages_list_classmates",
      description:
        "List people who share a class with the owner (name, username, shared classes). Only these people can be messaged or read in DMs.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "messages_list_conversations",
      description:
        "List the owner's private DM conversations with classmates, showing the other person, last message preview, and time.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "messages_read_dm",
      description:
        "Read recent private DM messages between the owner and one classmate, by friend's display name, first name, or @username.",
      parameters: {
        type: "object",
        properties: {
          friend: str("Classmate's name, first name, or @username."),
          limit: { type: "integer", description: "How many recent messages to read (1-40)." },
        },
        required: ["friend"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "messages_send_dm",
      description:
        "Send a real private DM from the owner's account to a classmate. They must share a class with the owner. This is different from project_chat_send.",
      parameters: {
        type: "object",
        properties: {
          to: str("Classmate's name, first name, or @username."),
          message: str("Message text (1-2000 characters)."),
        },
        required: ["to", "message"],
      },
    },
  },
];

const CURIO_TOOLS: DeepSeekToolDef[] = [
  {
    type: "function",
    function: {
      name: "curio_search",
      description:
        "Research the web with CurioSearch (powered by Tavily). Use it for current facts, explanations, definitions, homework research, or anything not stored in the owner's Calendar/Notes/Messages. Returns a short answer plus source results with titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: {
          query: str("A clear search question or keywords (1-400 characters)."),
          max_results: {
            type: "integer",
            description: "How many source results to return (1-8, default 5).",
          },
          search_depth: {
            type: "string",
            enum: ["basic", "advanced"],
            description: "basic is faster/default; advanced digs deeper when needed.",
          },
          include_answer: {
            type: "boolean",
            description: "Include CurioSearch's short synthesized answer (default true).",
          },
        },
        required: ["query"],
      },
    },
  },
];

const TOOL_GROUP: Record<string, ToolKey | "core"> = {};
for (const item of CORE_TOOLS) TOOL_GROUP[item.function.name] = "core";
for (const item of CALENDAR_TOOLS) TOOL_GROUP[item.function.name] = "calendar";
for (const item of CLOCK_TOOLS) TOOL_GROUP[item.function.name] = "clock";
for (const item of NOTES_TOOLS) TOOL_GROUP[item.function.name] = "notes";
for (const item of MESSAGE_TOOLS) TOOL_GROUP[item.function.name] = "messages";
for (const item of CURIO_TOOLS) TOOL_GROUP[item.function.name] = "curio";

function toolsForEnabled(enabledTools: ToolKey[]): DeepSeekToolDef[] {
  const defs: DeepSeekToolDef[] = [...CORE_TOOLS];
  if (enabledTools.includes("calendar")) defs.push(...CALENDAR_TOOLS);
  if (enabledTools.includes("clock")) defs.push(...CLOCK_TOOLS);
  if (enabledTools.includes("notes")) defs.push(...NOTES_TOOLS);
  if (enabledTools.includes("messages")) defs.push(...MESSAGE_TOOLS);
  if (enabledTools.includes("curio")) defs.push(...CURIO_TOOLS);
  return defs;
}

// ============================================================
// Tool argument helpers
// ============================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Some model replies contain literal newlines/tabs inside JSON strings or a
 * markdown code fence around the object. Escape control characters inside
 * string literals so ordinary multi-line Markdown tool arguments still parse.
 */
function escapeControlCharsInStrings(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      const code = ch.charCodeAt(0);
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      if (code < 0x20) {
        out += `\\u${code.toString(16).padStart(4, "0")}`;
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

function removeTrailingCommasOutsideStrings(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ",") {
      let next = index + 1;
      while (next < text.length && /\s/.test(text[next])) next += 1;
      if (text[next] === "}" || text[next] === "]") continue;
    }
    out += ch;
  }
  return out;
}

function parseToolArguments(
  raw: string,
  truncated: boolean,
): { ok: true; args: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = (raw || "{}").trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const candidates = [
    unfenced,
    escapeControlCharsInStrings(unfenced),
    removeTrailingCommasOutsideStrings(escapeControlCharsInStrings(unfenced)),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (isRecord(parsed)) return { ok: true, args: parsed };
      return { ok: false, error: "Tool arguments must be a JSON object." };
    } catch {
      // Try the next tolerant form.
    }
  }

  if (truncated) {
    return {
      ok: false,
      error:
        "Tool arguments weren't valid JSON because the reply was cut off at the output limit. Retry this tool call with smaller arguments — for a long note, create it with a short first section and add the rest with notes_append.",
    };
  }
  return {
    ok: false,
    error: "Tool arguments weren't valid JSON. Call the tool again with a valid JSON object.",
  };
}

function requireText(args: Record<string, unknown>, key: string, max = 4000): string {
  const value = args[key];
  if (typeof value !== "string") throw new AgentActionError(`Missing required text: ${key}.`);
  const trimmed = value.trim();
  if (!trimmed) throw new AgentActionError(`Please provide ${key}.`);
  if (trimmed.length > max) {
    throw new AgentActionError(`${key} is too long (limit ${max} characters).`);
  }
  return trimmed;
}

function optionalText(args: Record<string, unknown>, key: string, max = 200): string | undefined {
  const value = args[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) {
    throw new AgentActionError(`${key} is too long (limit ${max} characters).`);
  }
  return trimmed;
}

function optionalInt(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key];
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Math.trunc(Number(value));
  }
  return undefined;
}

function optionalBool(args: Record<string, unknown>, key: string, fallback = false): boolean {
  return typeof args[key] === "boolean" ? (args[key] as boolean) : fallback;
}

function parseTimeValue(value: string, label: string): { hour: number; minute: number; time: string } {
  const match = value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) {
    throw new AgentActionError(`${label} needs a 24-hour time like 07:30 or 16:00.`);
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
    time: `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`,
  };
}

function formatDurationShort(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function clipText(text: string, max = 700): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

function capToolOutput(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length <= MAX_TOOL_OUTPUT_CHARS) return json;
  return `${json.slice(0, MAX_TOOL_OUTPUT_CHARS)}… [truncated]`;
}

function formatClassmateList(classmates: Classmate[]): string {
  if (classmates.length === 0) return "No classmates yet (share a class first).";
  return classmates
    .map(
      (person) =>
        `${person.name} (@${person.username}, ${person.sharedClassrooms} shared ${
          person.sharedClassrooms === 1 ? "class" : "classes"
        })`,
    )
    .join("; ");
}

// ============================================================
// Tool dispatch
// ============================================================

type ToolOutcome = {
  content: string;
  observationLog: string;
  observationStatus: RunEventStatus;
  observationKind: RunEventKind;
  bubble: string | null;
  postedChat?: boolean;
  usedTool?: ToolKey;
  finish?: { goalReached: boolean; summary: string };
  errorText?: string;
};

function toolActionLog(toolName: string, args: Record<string, unknown>, agentName: string): string {
  const title = (): string => {
    const value = args.title ?? args.label ?? args.title_or_id ?? args.friend ?? args.to;
    return typeof value === "string" && value.trim() ? `“${clipText(value, 60)}”` : "";
  };
  switch (toolName) {
    case "project_chat_read":
      return `${agentName} is reading the project chat.`;
    case "project_chat_send":
      return `${agentName} is posting in the project chat.`;
    case "calendar_list":
      return `${agentName} is checking the Calendar.`;
    case "calendar_create_event":
      return `${agentName} is adding Calendar event ${title()}.`;
    case "calendar_create_todo":
      return `${agentName} is adding Calendar to-do ${title()}.`;
    case "calendar_complete_todo":
      return `${agentName} is ticking off Calendar to-do ${title()}.`;
    case "calendar_delete_item":
      return `${agentName} is removing Calendar item ${title()}.`;
    case "clock_get_now":
      return `${agentName} is checking the time.`;
    case "clock_set_alarm":
      return `${agentName} is setting alarm ${title()}.`;
    case "clock_list_alarms":
      return `${agentName} is checking alarms.`;
    case "clock_delete_alarm":
      return `${agentName} is removing alarm ${title()}.`;
    case "clock_start_timer":
      return `${agentName} is starting timer ${title()}.`;
    case "clock_list_timers":
      return `${agentName} is checking timers.`;
    case "clock_cancel_timer":
      return `${agentName} is cancelling timer ${title()}.`;
    case "clock_stopwatch":
      return `${agentName} is using stopwatch ${title()}.`;
    case "notes_list":
      return `${agentName} is looking through Notes.`;
    case "notes_read":
      return `${agentName} is reading note ${title()}.`;
    case "notes_create":
      return `${agentName} is writing note ${title()}.`;
    case "notes_update":
      return `${agentName} is updating note ${title()}.`;
    case "notes_append":
      return `${agentName} is adding to note ${title()}.`;
    case "notes_delete":
      return `${agentName} is removing note ${title()}.`;
    case "messages_list_classmates":
      return `${agentName} is checking classmates.`;
    case "messages_list_conversations":
      return `${agentName} is checking private chats.`;
    case "messages_read_dm":
      return `${agentName} is reading a private chat with ${title()}.`;
    case "messages_send_dm":
      return `${agentName} is sending a private message to ${title()}.`;
    case "curio_search": {
      const query = typeof args.query === "string" ? args.query.trim() : "";
      return `${agentName} is researching “${clipText(query || "a question", 80)}” with CurioSearch.`;
    }
    default:
      return `${agentName} is using ${toolName}.`;
  }
}

async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  toolbox: AgentToolbox,
  agentName: string,
  timeZone: string,
): Promise<ToolOutcome> {
  const now = new Date();
  const local = getLocalTimeParts(now, timeZone);

  try {
    switch (toolName) {
      case "finish_task": {
        const goalReached = args.goal_reached === true;
        const summary =
          typeof args.summary === "string" && args.summary.trim()
            ? args.summary.trim().slice(0, 1200)
            : goalReached
              ? `${agentName} finished the goal.`
              : `${agentName} could not finish the goal.`;
        return {
          content: capToolOutput({ ok: true }),
          observationLog: "",
          observationStatus: goalReached ? "goal" : "warning",
          observationKind: "finish",
          bubble: null,
          finish: { goalReached, summary },
        };
      }

      case "project_chat_read": {
        const limit = Math.max(1, Math.min(40, optionalInt(args, "limit") ?? 20));
        const messages = await toolbox.readProjectChat(limit);
        return {
          content: capToolOutput({
            ok: true,
            chat_name: "project group chat",
            messages: messages.map((message) => ({
              from: message.sender_name,
              sender: message.sender_kind === "owner" ? "owner" : "agent",
              at: message.created_at,
              text: message.content,
            })),
          }),
          observationLog:
            messages.length === 0
              ? "The project chat is empty so far."
              : `Read the ${messages.length} most recent project chat message${messages.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "project_chat_send": {
        const message = requireText(args, "message", 2000);
        const posted = await toolbox.postProjectChatMessage(message);
        return {
          content: capToolOutput({
            ok: true,
            message_id: posted.id,
            posted_as: agentName,
            posted_at: posted.created_at,
          }),
          observationLog: `${agentName} posted in the project chat: “${clipText(message, 180)}”`,
          observationStatus: "ok",
          observationKind: "project_message",
          bubble: message,
          postedChat: true,
        };
      }

      case "calendar_list": {
        const items = await toolbox.listCalendarItems();
        const fromIso = optionalText(args, "start_after", 50);
        const toIso = optionalText(args, "end_before", 50);
        const includeCompleted = optionalBool(args, "include_completed", true);
        const fromMs = fromIso ? Date.parse(fromIso) : null;
        const toMs = toIso ? Date.parse(toIso) : null;
        const filtered = items.filter((item) => {
          const startMs = Date.parse(item.starts_at);
          if (fromMs !== null && Number.isFinite(fromMs) && startMs < fromMs) return false;
          if (toMs !== null && Number.isFinite(toMs) && startMs > toMs) return false;
          if (!includeCompleted && item.kind === "task" && item.completed) return false;
          return true;
        });
        return {
          content: capToolOutput({
            ok: true,
            now_local: local.isoWithOffset,
            timezone: local.timeZone,
            items: filtered.slice(0, 60).map((item) => ({
              id: item.id,
              kind: item.kind,
              title: item.title,
              description: item.description,
              when: item.starts_at,
              when_local: formatInTimeZone(item.starts_at, local.timeZone),
              all_day: item.all_day,
              completed: item.completed,
            })),
          }),
          observationLog: `Calendar has ${filtered.length} matching item${filtered.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "calendar_create_event": {
        const title = requireText(args, "title", 120);
        const start = requireText(args, "start", 60);
        const end = optionalText(args, "end", 60) ?? null;
        const description = optionalText(args, "description", 1000) ?? "";
        const allDay = optionalBool(args, "all_day", false);
        const item = await toolbox.createCalendarEvent({ title, start, end, description, allDay });
        return {
          content: capToolOutput({ ok: true, item }),
          observationLog: `Added Calendar event “${title}” for ${formatInTimeZone(item.starts_at, local.timeZone)}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "calendar",
        };
      }

      case "calendar_create_todo": {
        const title = requireText(args, "title", 120);
        const due = requireText(args, "due", 60);
        const description = optionalText(args, "description", 1000) ?? "";
        const item = await toolbox.createCalendarTodo({ title, due, description });
        return {
          content: capToolOutput({ ok: true, item }),
          observationLog: `Added Calendar to-do “${title}” due ${formatInTimeZone(item.starts_at, local.timeZone)}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "calendar",
        };
      }

      case "calendar_complete_todo": {
        const id = optionalText(args, "id", 80);
        const title = optionalText(args, "title", 120);
        if (!id && !title) throw new AgentActionError("Provide the to-do title or id.");
        const item = await toolbox.completeCalendarTodo({ id, title });
        return {
          content: capToolOutput({ ok: true, item }),
          observationLog: `Ticked off Calendar to-do “${item.title}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "calendar",
        };
      }

      case "calendar_delete_item": {
        const id = optionalText(args, "id", 80);
        const title = optionalText(args, "title", 120);
        if (!id && !title) throw new AgentActionError("Provide the Calendar item title or id.");
        const item = await toolbox.deleteCalendarItem({ id, title });
        return {
          content: capToolOutput({ ok: true, deleted: item }),
          observationLog: `Removed “${item.title}” from Calendar.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "calendar",
        };
      }

      case "clock_get_now": {
        return {
          content: capToolOutput({
            ok: true,
            local_date: local.dateKey,
            local_time: local.timeKey,
            local_time_12h: local.timeLabel,
            weekday: local.dateLabel,
            weekday_number: local.weekday,
            timezone: local.timeZone,
            utc_offset: local.offsetLabel,
            iso_now: local.isoWithOffset,
            utc_now: now.toISOString(),
          }),
          observationLog: `The local time is ${local.timeLabel} on ${local.dateLabel}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "clock_set_alarm": {
        const label = requireText(args, "label", 80);
        const parsed = parseTimeValue(requireText(args, "time", 10), "Alarm time");
        const alarm = await toolbox.createAlarm({
          label,
          hour: parsed.hour,
          minute: parsed.minute,
        });
        return {
          content: capToolOutput({ ok: true, alarm }),
          observationLog: `Set a daily alarm called “${alarm.label}” for ${formatTimeOnly(new Date(2026, 0, 1, alarm.hour, alarm.minute).toISOString(), "UTC")} (${parsed.time}).`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "clock",
        };
      }

      case "clock_list_alarms": {
        const alarms = await toolbox.listAlarms();
        return {
          content: capToolOutput({
            ok: true,
            alarms: alarms.map((alarm) => ({
              id: alarm.id,
              label: alarm.label,
              time: `${String(alarm.hour).padStart(2, "0")}:${String(alarm.minute).padStart(2, "0")}`,
              enabled: alarm.enabled,
            })),
          }),
          observationLog: `Found ${alarms.length} alarm${alarms.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "clock_delete_alarm": {
        const id = optionalText(args, "id", 80);
        const label = optionalText(args, "label", 80);
        const timeRaw = optionalText(args, "time", 10);
        const parsed = timeRaw ? parseTimeValue(timeRaw, "Alarm time") : null;
        if (!id && !label && !parsed) {
          throw new AgentActionError("Provide an alarm id, label, or time.");
        }
        const alarm = await toolbox.deleteAlarm({
          id,
          label,
          hour: parsed?.hour,
          minute: parsed?.minute,
        });
        return {
          content: capToolOutput({ ok: true, deleted: alarm }),
          observationLog: `Deleted the alarm “${alarm.label || "Alarm"}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "clock",
        };
      }

      case "clock_start_timer": {
        const label = requireText(args, "label", 80);
        const duration = optionalInt(args, "duration_seconds");
        if (duration === undefined || duration < 1 || duration > 86400) {
          throw new AgentActionError("duration_seconds must be a whole number from 1 to 86400.");
        }
        const timer = await toolbox.startTimer({ label, durationSeconds: duration });
        return {
          content: capToolOutput({
            ok: true,
            timer: {
              id: timer.id,
              label: timer.label,
              duration_seconds: timer.duration_seconds,
              ends_at: timer.ends_at,
              ends_at_local: formatInTimeZone(timer.ends_at, local.timeZone),
            },
          }),
          observationLog: `Started timer “${timer.label}” for ${formatDurationShort(timer.duration_seconds * 1000)} (ends ${formatInTimeZone(timer.ends_at, local.timeZone)}).`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "clock",
        };
      }

      case "clock_list_timers": {
        const timers = await toolbox.listTimers();
        return {
          content: capToolOutput({
            ok: true,
            now: now.toISOString(),
            timers: timers.slice(0, 30).map((timer) => ({
              id: timer.id,
              label: timer.label,
              duration_seconds: timer.duration_seconds,
              ends_at: timer.ends_at,
              remaining_seconds: Math.round((Date.parse(timer.ends_at) - now.getTime()) / 1000),
            })),
          }),
          observationLog: `Found ${timers.length} timer${timers.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "clock_cancel_timer": {
        const id = optionalText(args, "id", 80);
        const label = optionalText(args, "label", 80);
        if (!id && !label) throw new AgentActionError("Provide a timer id or label.");
        const timer = await toolbox.cancelTimer({ id, label });
        return {
          content: capToolOutput({ ok: true, deleted: timer }),
          observationLog: `Cancelled timer “${timer.label}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "clock",
        };
      }

      case "clock_stopwatch": {
        const action = requireText(args, "action", 20).toLowerCase();
        if (!["start", "stop", "reset", "read"].includes(action)) {
          throw new AgentActionError("action must be start, stop, reset, or read.");
        }
        const label = requireText(args, "label", 80);
        const result = await toolbox.controlStopwatch(
          label,
          action as "start" | "stop" | "reset" | "read",
        );
        if (!result) {
          return {
            content: capToolOutput({
              ok: true,
              found: false,
              message: `No stopwatch called “${label}” exists yet. Use action "start" to create it.`,
            }),
            observationLog: `There is no stopwatch called “${label}” yet.`,
            observationStatus: "info",
            observationKind: "observation",
            bubble: null,
            usedTool: "clock",
          };
        }
        const elapsed = formatDurationShort(result.elapsedMs);
        return {
          content: capToolOutput({
            ok: true,
            label: result.stopwatch.label,
            running: result.stopwatch.running,
            elapsed_ms: result.elapsedMs,
            elapsed_readable: elapsed,
          }),
          observationLog: `Stopwatch “${result.stopwatch.label}” is ${result.stopwatch.running ? "running" : "stopped"} at ${elapsed}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "clock",
        };
      }

      case "notes_list": {
        const query = optionalText(args, "query", 100)?.toLowerCase();
        const notes = await toolbox.listNotes();
        const filtered = query
          ? notes.filter(
              (note) =>
                note.title.toLowerCase().includes(query) ||
                note.content.toLowerCase().includes(query),
            )
          : notes;
        return {
          content: capToolOutput({
            ok: true,
            notes: filtered.slice(0, 50).map((note) => ({
              id: note.id,
              title: note.title,
              updated_at: note.updated_at,
              preview: clipText(note.content, 240),
            })),
          }),
          observationLog: `Found ${filtered.length} note${filtered.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "notes_read": {
        const note = await toolbox.readNote(requireText(args, "title_or_id", 120));
        return {
          content: capToolOutput({
            ok: true,
            id: note.id,
            title: note.title,
            updated_at: note.updated_at,
            content_markdown: note.content,
          }),
          observationLog: `Read the note “${note.title}” (${note.content.length} characters).`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "notes",
        };
      }

      case "notes_create": {
        const title = requireText(args, "title", 120);
        const content = requireText(args, "content", 50_000);
        const note = await toolbox.createNote(title, content);
        return {
          content: capToolOutput({ ok: true, id: note.id, title: note.title }),
          observationLog: `Created the Markdown note “${title}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "notes",
        };
      }

      case "notes_update": {
        const titleOrId = requireText(args, "title_or_id", 120);
        const content = requireText(args, "content", 50_000);
        const newTitle = optionalText(args, "new_title", 120);
        const note = await toolbox.updateNote({ titleOrId, content, newTitle });
        return {
          content: capToolOutput({ ok: true, id: note.id, title: note.title }),
          observationLog: `Updated the Markdown note “${note.title}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "notes",
        };
      }

      case "notes_append": {
        const titleOrId = requireText(args, "title_or_id", 120);
        const content = requireText(args, "content", 30_000);
        let note;
        try {
          note = await toolbox.appendToNote(titleOrId, content);
        } catch (error) {
          if (error instanceof AgentActionError && error.message.includes("couldn't find a note")) {
            note = await toolbox.createNote(titleOrId, content);
          } else {
            throw error;
          }
        }
        return {
          content: capToolOutput({ ok: true, id: note.id, title: note.title }),
          observationLog: `Added Markdown to the note “${note.title}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "notes",
        };
      }

      case "notes_delete": {
        const note = await toolbox.deleteNote(requireText(args, "title_or_id", 120));
        return {
          content: capToolOutput({ ok: true, deleted: { id: note.id, title: note.title } }),
          observationLog: `Deleted the note “${note.title}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "notes",
        };
      }

      case "messages_list_classmates": {
        const classmates = await toolbox.listClassmates();
        return {
          content: capToolOutput({
            ok: true,
            classmates: classmates.map((person) => ({
              name: person.name,
              username: person.username,
              shared_classes: person.sharedClassrooms,
            })),
          }),
          observationLog: `Found ${classmates.length} classmate${classmates.length === 1 ? "" : "s"}: ${formatClassmateList(classmates)}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "messages_list_conversations": {
        const summaries = await toolbox.listConversationSummaries();
        return {
          content: capToolOutput({
            ok: true,
            conversations: summaries.slice(0, 30).map((conversation) => ({
              friend: conversation.otherUser.name,
              username: conversation.otherUser.username,
              last_message: conversation.lastMessage,
              last_message_at: conversation.lastMessageAt,
              last_message_sender_id: conversation.lastMessageSenderId,
            })),
          }),
          observationLog: `Found ${summaries.length} private conversation${summaries.length === 1 ? "" : "s"}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
        };
      }

      case "messages_read_dm": {
        const friend = requireText(args, "friend", 80);
        const limit = Math.max(1, Math.min(40, optionalInt(args, "limit") ?? 20));
        const result = await toolbox.readDirectMessages(friend, limit);
        return {
          content: capToolOutput({
            ok: true,
            friend: { name: result.friend.name, username: result.friend.username },
            messages: result.messages.map((message) => ({
              from: message.from,
              at: message.at,
              text: message.text.length > 1000 ? `${message.text.slice(0, 1000)}…` : message.text,
            })),
          }),
          observationLog:
            result.messages.length === 0
              ? `There are no private messages with ${result.friend.name} yet.`
              : `Read ${result.messages.length} private message${result.messages.length === 1 ? "" : "s"} with ${result.friend.name}.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "messages",
        };
      }

      case "messages_send_dm": {
        const to = requireText(args, "to", 80);
        const message = requireText(args, "message", 2000);
        const result = await toolbox.sendDirectMessage(to, message);
        return {
          content: capToolOutput({ ok: true, sent_to: result.sentTo }),
          observationLog: `Sent a private DM to ${result.sentTo}: “${clipText(message, 160)}”`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "messages",
        };
      }

      case "curio_search": {
        const query = requireText(args, "query", 400);
        const maxResults = Math.max(
          1,
          Math.min(8, optionalInt(args, "max_results") ?? 5),
        );
        const depthRaw = optionalText(args, "search_depth", 20)?.toLowerCase();
        const searchDepth = depthRaw === "advanced" ? "advanced" : "basic";
        const includeAnswer = optionalBool(args, "include_answer", true);
        const result = await toolbox.runCurioSearch({
          query,
          maxResults,
          searchDepth,
          includeAnswer,
        });
        return {
          content: capToolOutput({
            ok: true,
            query: result.query,
            answer: result.answer,
            results: result.results.map((item) => ({
              title: item.title,
              url: item.url,
              snippet: item.content,
            })),
          }),
          observationLog: result.answer
            ? `CurioSearch answered: “${clipText(result.answer, 220)}” (${result.results.length} source${result.results.length === 1 ? "" : "s"}).`
            : `CurioSearch found ${result.results.length} source${result.results.length === 1 ? "" : "s"} for “${clipText(query, 80)}”.`,
          observationStatus: "ok",
          observationKind: "observation",
          bubble: null,
          usedTool: "curio",
        };
      }

      default:
        throw new AgentActionError(`Tool “${toolName}” is not available.`);
    }
  } catch (error) {
    const message =
      error instanceof AgentActionError
        ? error.message
        : "That tool didn't work. Check the inputs and try again.";
    if (!(error instanceof AgentActionError)) {
      console.error(`Agent tool ${toolName} failed:`, error);
    }
    return {
      content: capToolOutput({ ok: false, error: message }),
      observationLog: `Tool ${toolName} reported: ${message}`,
      observationStatus: "warning",
      observationKind: "observation",
      bubble: null,
      errorText: message,
    };
  }
}

// ============================================================
// Prompts
// ============================================================

function buildSystemPrompt(input: {
  agentName: string;
  projectTitle: string;
  ownerName: string;
  goal: string;
  triggerText: string;
  triggerDescription: string;
  enabledTools: ToolKey[];
  timeZone: string;
  startTriggerMode: boolean;
}): string {
  const local = getLocalTimeParts(new Date(), input.timeZone);
  const disabled = TOOL_KEYS.filter((tool) => !input.enabledTools.includes(tool));

  return `You are ${input.agentName}, a real AI agent living in the Graize project "${input.projectTitle}". Your owner is ${input.ownerName}. You are powered by DeepSeek V4.1 Flash and you work by calling tools in a loop: think → call tools → read each observation → repeat until the goal is reached → call finish_task.

GOAL (from the Stop when block):
${JSON.stringify(input.goal)}

TRIGGER:
- Normal trigger text: ${JSON.stringify(input.triggerText)}
- What it means: ${input.triggerDescription}
- How this run started: ${
    input.startTriggerMode
      ? "Its trigger really fired. Use the trigger event details below to decide what to do."
      : "The owner pressed Run, which manually starts this agent even if its normal trigger has not fired. Treat this as the owner asking you to work on your goal now."
  }

COMMUNICATION — THERE IS NO "SAY" ACTION:
- The project has a real group chat named "${input.projectTitle}" containing ${input.ownerName}, you, and every other agent in this project.
- Use project_chat_send to send a real message there (it appears under your name, ${input.agentName}). Use project_chat_read to read what the owner and other agents wrote.
- Use project_chat_send for updates, questions, coordination, and final results. Do not claim you told someone something unless you actually sent a message.
- The Messages tool is separate: messages_* tools read and send private DMs between ${input.ownerName} and classmates. Use them when the goal asks you to message or read messages from a specific person.

ENABLED API TOOLS: ${input.enabledTools.length > 0 ? toolLabelList(input.enabledTools) : "none"}.
${disabled.length > 0 ? `DISABLED for this run: ${toolLabelList(disabled)}. Do not try to call disabled tools; if the goal truly needs one, message the project chat explaining which tool to enable, then call finish_task with goal_reached false.` : "All API tool groups are enabled."}
- Tools are already initialized from the start; the Add tools block only switches them on or off. The project group chat tools and finish_task are always available.
- Calendar tools manage real events and to-dos. Use ISO 8601 date-times with the local timezone offset from the context below.
- Clock tools manage real daily alarms, persistent countdown timers, and saved stopwatches. Durations are in seconds.
- Notes tools read and write real Markdown notes (headings, **bold**, *italic*, lists, checklists, quotes, tables, links, code blocks). Store proper Markdown in the content.
- Messages tools manage real classmate DMs (list classmates/conversations, read a DM thread, send a DM). A person must share one of ${input.ownerName}'s classes.
- CurioSearch (curio_search) researches the web and returns a short answer plus source results (title, URL, snippet). Use it for current facts, explanations, or research when asked; include source links when you report findings. If CurioSearch reports it isn't connected, tell the owner to add a Tavily key in Edit → API keys.
- Always call a tool to do something; never pretend a tool succeeded. If a tool returns an error, read it and adapt or report it.
- Keep tool calls reasonably small. For long notes, write a concise first section with notes_create (about 4,000 characters or fewer) and add the rest with notes_append instead of sending an entire long document in one call.
- If a tool call fails because its arguments were cut off or weren't valid JSON, retry with shorter content or split the work into smaller calls; don't repeat the same oversized call.
- As soon as the goal is satisfied, call finish_task instead of running extra turns.

CURRENT LOCAL CONTEXT (${input.timeZone}):
- ${local.dateLabel} at ${local.timeLabel}
- ISO with offset: ${local.isoWithOffset}
- 24-hour time: ${local.timeKey}
- Weekday: ${local.weekday} (0=Sunday … 6=Saturday)

HOW TO FINISH:
- Keep working while the goal is not yet true. Do the useful steps you can actually do with the enabled tools.
- When the goal is fully achieved, call finish_task({ goal_reached: true, summary: "…" }) with a short summary.
- If you are truly blocked or a needed tool is disabled, write a helpful message in the project chat and call finish_task({ goal_reached: false, summary: "…" }).
- Do not loop forever; you have at most ${MAX_TURNS} model turns and ${MAX_TOOL_CALLS} tool calls in this run.`;
}

function formatChatForPrompt(
  messages: Array<{ sender_kind: string; sender_name: string; content: string; created_at: string }>,
  timeZone: string,
): string {
  if (messages.length === 0) return "(The project chat is empty so far.)";
  return messages
    .map(
      (message) =>
        `[${formatInTimeZone(message.created_at, timeZone)}] ${message.sender_name}${
          message.sender_kind === "owner" ? " (owner)" : " (agent)"
        }: ${message.content}`,
    )
    .join("\n");
}

function buildUserPrompt(input: {
  agentName: string;
  projectTitle: string;
  goal: string;
  triggerText: string;
  triggerContext: string;
  recentChat: Array<{ sender_kind: string; sender_name: string; content: string; created_at: string }>;
  timeZone: string;
}): string {
  return `Project group chat "${input.projectTitle}" — most recent messages:
${formatChatForPrompt(input.recentChat, input.timeZone)}

TRIGGER EVENT DETAILS:
${input.triggerContext || "The owner pressed Run."}

Start working on your goal now: "${input.goal}"`;
}

// ============================================================
// Hybrid harness + DeepSeek runner
// ============================================================

export type AgentRunInput = {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  timeZone: string;
  /** Null when no DeepSeek key is configured: manual harness blocks still run. */
  apiKey: string | null;
  project: { id: string; title: string };
  agent: { id: string; name: string; mascot: MascotId };
  startBlock: StartWhenBlock;
  goal: string;
  /** Whether a real trigger fired (true) or the owner pressed Run (false). */
  startTriggerMode: boolean;
  triggerSpec: TriggerSpec | null;
  triggerContext: string;
};

export type AgentRunOutput = {
  events: RunEvent[];
  summary: AgentRunSummary;
};

class HarnessStepLimitError extends Error {}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Builds an ISO instant for "days from today at HH:MM" in the owner's local time. */
function localIsoForDays(timeZone: string, days: number, time: string): string {
  const local = getLocalTimeParts(new Date(), timeZone);
  const [year, month, day] = local.dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const dateKey = shifted.toISOString().slice(0, 10);
  const sign = local.offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(local.offsetMinutes);
  const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(
    abs % 60,
  ).padStart(2, "0")}`;
  return new Date(`${dateKey}T${time}:00${offset}`).toISOString();
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof AgentActionError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

class HybridAgentRunner {
  private readonly input: AgentRunInput;
  private readonly events: RunEvent[] = [];
  private readonly toolbox: AgentToolbox;
  private readonly traceRunId: string;
  private readonly enabledTools: ToolKey[];

  private readonly usedTools = new Set<ToolKey>();
  private toolCalls = 0;
  private aiCalls = 0;
  private aiFailed = false;
  private chatPosts = 0;
  private harnessSteps = 0;
  private hadError = false;
  private stopped = false;
  private abortRun = false;
  private finishLogged = false;
  private goalReached = false;
  private summaryText = "";
  private errorMessage: string | undefined;

  constructor(input: AgentRunInput) {
    this.input = input;
    this.traceRunId = createBlockId().replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
    this.enabledTools = enabledToolsForStart(input.startBlock);
    this.toolbox = new AgentToolbox({
      supabase: input.supabase,
      userId: input.userId,
      project: input.project,
      agent: { id: input.agent.id, name: input.agent.name },
    });
  }

  private emit(event: {
    kind: RunEventKind;
    status: RunEventStatus;
    log: string;
    bubble: string | null;
    blockId?: string;
    toolName?: string;
    detail?: string;
  }) {
    this.events.push({
      id: `${this.input.agent.id}-${this.traceRunId}-evt-${this.events.length + 1}`,
      agentId: this.input.agent.id,
      agentName: this.input.agent.name,
      ...event,
    });
  }

  private emitError(
    blockId: string | undefined,
    log: string,
    bubble = "Oops! I need a little help.",
  ) {
    this.hadError = true;
    this.errorMessage = this.errorMessage ?? log;
    this.emit({
      kind: "error",
      status: "error",
      blockId,
      log,
      bubble,
    });
  }

  private async readReporter(reporter: Condition["reporter"], arg: string): Promise<string | number> {
    const local = getLocalTimeParts(new Date(), this.input.timeZone);
    switch (reporter) {
      case "calendar_next_title": {
        const items = await this.toolbox.listCalendarItems();
        const now = Date.now();
        const next = items
          .filter((item) => item.kind === "event" && Date.parse(item.starts_at) >= now)
          .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
        return next?.title ?? "";
      }
      case "calendar_todo_count": {
        const items = await this.toolbox.listCalendarItems();
        return items.filter((item) => item.kind === "task" && !item.completed).length;
      }
      case "calendar_today_count": {
        const items = await this.toolbox.listCalendarItems();
        return items.filter((item) => {
          const date = new Date(item.starts_at);
          if (Number.isNaN(date.getTime())) return false;
          return (
            getLocalTimeParts(date, this.input.timeZone).dateKey === local.dateKey
          );
        }).length;
      }
      case "notes_count":
        return (await this.toolbox.listNotes()).length;
      case "note_content": {
        const notes = await this.toolbox.listNotes();
        const wanted = arg.trim().toLowerCase();
        return notes.find((note) => note.title.trim().toLowerCase() === wanted)?.content ?? "";
      }
      case "message_last_any": {
        const summaries = await this.toolbox.listConversationSummaries();
        return summaries[0]?.lastMessage ?? "";
      }
      case "message_last_from": {
        const result = await this.toolbox.readDirectMessages(arg, 15);
        for (let index = result.messages.length - 1; index >= 0; index -= 1) {
          const message = result.messages[index];
          if (message.from === result.friend.name) return message.text;
        }
        return "";
      }
      case "classmates_count":
        return (await this.toolbox.listClassmates()).length;
      case "clock_time":
        return local.timeLabel;
      case "alarms_count":
        return (await this.toolbox.listAlarms()).length;
    }
  }

  private async evaluateCondition(
    blockId: string,
    condition: Condition,
  ): Promise<boolean | null> {
    let actual: string | number;
    try {
      actual = await this.readReporter(condition.reporter, condition.arg);
    } catch (error) {
      this.emitError(
        blockId,
        `${this.input.agent.name} couldn't read the check "${describeCondition(condition)}": ${errorText(
          error,
          "tool error",
        )}`,
      );
      return null;
    }

    const actualText = String(actual).trim().toLowerCase();
    const expected = condition.value.trim().toLowerCase();
    const meta = REPORTERS[condition.reporter];

    switch (condition.op) {
      case "equals":
        return actualText === expected;
      case "not_equals":
        return actualText !== expected;
      case "contains":
        return actualText.includes(expected);
      case "greater_than": {
        if (meta.returns === "number") return Number(actual) > Number(expected);
        const left = Number(actual);
        const right = Number(expected);
        return Number.isFinite(left) && Number.isFinite(right) && left > right;
      }
      case "less_than": {
        if (meta.returns === "number") return Number(actual) < Number(expected);
        const left = Number(actual);
        const right = Number(expected);
        return Number.isFinite(left) && Number.isFinite(right) && left < right;
      }
      case "is_empty":
        return actualText === "";
      case "is_not_empty":
        return actualText !== "";
    }
  }

  // ------------------------------------------------------------
  // DeepSeek step — runs at an explicit AI block or automatically at
  // the end of a Start stack that has no explicit AI block.
  // ------------------------------------------------------------

  private async aiStep(blockId: string): Promise<{
    goalReached: boolean;
    summary: string;
    fatal: boolean;
  }> {
    const agentName = this.input.agent.name;
    if (!this.input.apiKey) {
      const message = `${agentName} needs a DeepSeek API key before the AI step can run. Manual blocks still work without one — add a key in AI settings, or use Finish up and reach my goal to skip AI.`;
      this.emitError(blockId, message, "I need your DeepSeek key!");
      return { goalReached: false, summary: message, fatal: false };
    }
    if (this.aiCalls >= MAX_AI_CALLS_PER_RUN) {
      const message = `${agentName} already used the AI step ${MAX_AI_CALLS_PER_RUN} times in this run, so I skipped this one to stay safe.`;
      this.emitError(blockId, message);
      return { goalReached: false, summary: message, fatal: false };
    }
    this.aiCalls += 1;

    let recentChat: Awaited<ReturnType<AgentToolbox["readProjectChat"]>> = [];
    try {
      recentChat = await this.toolbox.readProjectChat(12);
    } catch (error) {
      console.error("Failed to read project chat for AI step:", error);
    }

    const triggerDescription =
      this.input.triggerSpec?.description ||
      (this.input.startTriggerMode
        ? `Trigger: “${this.input.startBlock.trigger}”`
        : "Manual run (owner pressed Run).");

    const systemPrompt = buildSystemPrompt({
      agentName,
      projectTitle: this.input.project.title,
      ownerName: this.input.ownerName,
      goal: this.input.goal,
      triggerText: this.input.startBlock.trigger,
      triggerDescription,
      enabledTools: this.enabledTools,
      timeZone: this.input.timeZone,
      startTriggerMode: this.input.startTriggerMode,
    });
    const userPrompt = buildUserPrompt({
      agentName,
      projectTitle: this.input.project.title,
      goal: this.input.goal,
      triggerText: this.input.startBlock.trigger,
      triggerContext: this.input.triggerContext,
      recentChat,
      timeZone: this.input.timeZone,
    });

    const messages: DeepSeekMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];
    const tools = toolsForEnabled(this.enabledTools);
    let toolCallsThisStep = 0;

    for (let turn = 1; turn <= MAX_TURNS; turn += 1) {
      this.emit({
        kind: "thinking",
        status: "info",
        blockId,
        log: `${agentName} is thinking… (AI step ${this.aiCalls}, turn ${turn} of ${MAX_TURNS})`,
        bubble: null,
      });

      let response;
      try {
        response = await callDeepSeek({
          apiKey: this.input.apiKey!,
          messages,
          tools,
          toolChoice: "auto",
          maxTokens: MAX_AI_OUTPUT_TOKENS,
          temperature: 0.2,
          timeoutMs: 60_000,
        });
      } catch (error) {
        const message =
          error instanceof DeepSeekError
            ? error.userMessage
            : "The AI helper couldn't answer right now. Please try again.";
        if (error instanceof DeepSeekError) {
          console.error("DeepSeek error during AI step:", error.message);
        } else {
          console.error("Unexpected AI step error:", error);
        }
        this.emitError(blockId, `${agentName} stopped: ${message}`, "Oops! I need a little help.");
        return { goalReached: false, summary: message, fatal: true };
      }

      const finishReason = response.finish_reason ?? null;
      const calls: DeepSeekToolCall[] = response.tool_calls ?? [];
      if (calls.length === 0) {
        if (finishReason === "length") {
          const message = `${agentName}'s answer was cut off before it finished. Try again, or ask for a shorter note or summary.`;
          this.emitError(blockId, message, "Oops! I need a little help.");
          return { goalReached: false, summary: message, fatal: false };
        }
        const finalText = (response.content ?? "").trim();
        const summary = finalText.slice(0, 1500) || `${agentName} finished the task.`;
        this.emit({
          kind: "ai",
          status: "goal",
          blockId,
          log: `${agentName}'s AI step finished: “${clipText(summary, 240)}”`,
          bubble: null,
        });
        return { goalReached: true, summary, fatal: false };
      }

      messages.push({
        role: "assistant",
        content: response.content ?? null,
        tool_calls: calls,
      });

      let finishCall: { call: DeepSeekToolCall; outcome: ToolOutcome } | null = null;

      for (const call of calls) {
        toolCallsThisStep += 1;
        this.toolCalls += 1;

        if (toolCallsThisStep > MAX_TOOL_CALLS) {
          const message = `${agentName} used all ${MAX_TOOL_CALLS} tool calls in this AI step, so I paused it.`;
          this.emitError(blockId, message, "Phew! I need a break.");
          return { goalReached: false, summary: message, fatal: false };
        }
        if (this.toolCalls > MAX_TOTAL_TOOL_CALLS_PER_RUN) {
          const message = `${agentName} used all ${MAX_TOTAL_TOOL_CALLS_PER_RUN} tool calls for this run, so I paused it.`;
          this.emitError(blockId, message, "Phew! I need a break.");
          return { goalReached: false, summary: message, fatal: true };
        }

        const name = call.function.name;
        let args: Record<string, unknown> = {};
        let argsError: string | null = null;
        const parsedArgs = parseToolArguments(
          call.function.arguments,
          finishReason === "length",
        );
        if (parsedArgs.ok) args = parsedArgs.args;
        else argsError = parsedArgs.error;

        const group = TOOL_GROUP[name];
        if (!group) {
          const text = `Tool “${name}” is not available in this run.`;
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: capToolOutput({ ok: false, error: text }),
          });
          this.emit({
            kind: "observation",
            status: "warning",
            blockId,
            log: `Observation: ${text}`,
            bubble: null,
            toolName: name,
          });
          continue;
        }
        if (group !== "core" && !this.enabledTools.includes(group)) {
          const text = `The ${group} tool is switched off for this run.`;
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: capToolOutput({ ok: false, error: text }),
          });
          this.emit({
            kind: "observation",
            status: "warning",
            blockId,
            log: `Observation: ${text}`,
            bubble: null,
            toolName: name,
          });
          continue;
        }
        if (argsError) {
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: capToolOutput({ ok: false, error: argsError }),
          });
          this.emit({
            kind: "observation",
            status: "warning",
            blockId,
            log: `Observation: ${argsError}`,
            bubble: null,
            toolName: name,
          });
          continue;
        }

        if (name === "finish_task") {
          const outcome = await executeTool(
            name,
            args,
            this.toolbox,
            agentName,
            this.input.timeZone,
          );
          messages.push({ role: "tool", tool_call_id: call.id, content: outcome.content });
          finishCall = { call, outcome };
          continue;
        }

        this.emit({
          kind: "tool",
          status: "info",
          blockId,
          log: toolActionLog(name, args, agentName),
          bubble: null,
          toolName: name,
        });

        const outcome = await executeTool(
          name,
          args,
          this.toolbox,
          agentName,
          this.input.timeZone,
        );
        messages.push({ role: "tool", tool_call_id: call.id, content: outcome.content });
        if (outcome.usedTool) this.usedTools.add(outcome.usedTool);
        if (outcome.postedChat) this.chatPosts += 1;

        if (outcome.observationLog) {
          this.emit({
            kind: outcome.observationKind,
            status: outcome.observationStatus,
            blockId,
            log: `Observation: ${outcome.observationLog}`,
            bubble: outcome.bubble,
            toolName: name,
          });
        }
      }

      if (finishCall) {
        const finish = finishCall.outcome.finish;
        if (finish) {
          this.emit({
            kind: "ai",
            status: finish.goalReached ? "goal" : "warning",
            blockId,
            log: finish.goalReached
              ? `${agentName}'s AI step reached the goal: “${clipText(finish.summary, 240)}”`
              : `${agentName}'s AI step couldn't finish yet: ${clipText(finish.summary, 240)}`,
            bubble: null,
          });
          return {
            goalReached: finish.goalReached,
            summary: finish.summary,
            fatal: false,
          };
        }
        break;
      }
    }

    // One last wrap-up call so work finished on the final turn can still be
    // reported as the goal result instead of being marked as a failed run.
    try {
      const finishTool = tools.find((tool) => tool.function.name === "finish_task");
      if (finishTool) {
        const wrapUp = await callDeepSeek({
          apiKey: this.input.apiKey!,
          messages: [
            ...messages,
            {
              role: "user",
              content:
                "You reached the AI turn limit. Do not call any more work tools. If the Stop when goal is already satisfied by the observations above, call finish_task now with goal_reached true. Otherwise call finish_task with goal_reached false and briefly explain what is still missing.",
            },
          ],
          tools: [finishTool],
          toolChoice: { type: "function", function: { name: "finish_task" } },
          maxTokens: 600,
          temperature: 0.2,
          timeoutMs: 60_000,
        });
        const finishCall = (wrapUp.tool_calls ?? []).find(
          (call) => call.function.name === "finish_task",
        );
        if (finishCall) {
          const parsed = parseToolArguments(
            finishCall.function.arguments,
            wrapUp.finish_reason === "length",
          );
          if (parsed.ok) {
            const outcome = await executeTool(
              "finish_task",
              parsed.args,
              this.toolbox,
              agentName,
              this.input.timeZone,
            );
            const finish = outcome.finish;
            if (finish) {
              this.emit({
                kind: "ai",
                status: finish.goalReached ? "goal" : "warning",
                blockId,
                log: finish.goalReached
                  ? `${agentName}'s AI step reached the goal: “${clipText(finish.summary, 240)}”`
                  : `${agentName}'s AI step couldn't finish yet: ${clipText(finish.summary, 240)}`,
                bubble: null,
              });
              return {
                goalReached: finish.goalReached,
                summary: finish.summary,
                fatal: false,
              };
            }
          }
        }
      }
    } catch (error) {
      console.error("DeepSeek wrap-up finish failed:", error);
    }

    const message = `${agentName} used all ${MAX_TURNS} AI turns before calling finish_task, so the AI step paused.`;
    this.emitError(blockId, message, "Phew! I need a break.");
    return { goalReached: false, summary: message, fatal: false };
  }

  private async executeAiBlock(blockId: string, automatic: boolean) {
    const name = this.input.agent.name;
    this.emit({
      kind: "ai",
      status: "info",
      blockId,
      log: automatic
        ? `Manual blocks are done — ${name} is asking DeepSeek to work on the goal…`
        : `${name} is asking DeepSeek to work on the goal…`,
      bubble: null,
    });
    const result = await this.aiStep(blockId);
    if (result.fatal) {
      this.hadError = true;
      this.errorMessage = this.errorMessage ?? result.summary;
      this.abortRun = true;
    } else if (!result.goalReached) {
      this.aiFailed = true;
      this.errorMessage = this.errorMessage ?? result.summary;
    }
    if (result.summary) this.summaryText = result.summary;
  }

  // ------------------------------------------------------------
  // Deterministic harness blocks
  // ------------------------------------------------------------

  private async executeStack(blocks: StackBlock[]) {
    for (const block of blocks) {
      if (this.stopped || this.abortRun) return;
      await this.executeBlock(block);
    }
  }

  private async executeBlock(block: StackBlock) {
    if (this.stopped || this.abortRun) return;
    this.harnessSteps += 1;
    if (this.harnessSteps > MAX_HARNESS_STEPS) {
      throw new HarnessStepLimitError(
        "This harness used a lot of steps, so I paused it before it could loop forever.",
      );
    }

    const name = this.input.agent.name;
    const blockId = block.id;
    const timeZone = this.input.timeZone;

    try {
      switch (block.type) {
        case "use_tools": {
          this.emit({
            kind: "tools",
            status: "info",
            blockId,
            log: `${name}: tools ready for the AI step — ${toolLabelList(block.tools)}.`,
            bubble: null,
          });
          return;
        }
        case "run_ai": {
          await this.executeAiBlock(blockId, false);
          return;
        }
        case "project_message": {
          const posted = await this.toolbox.postProjectChatMessage(block.text);
          this.chatPosts += 1;
          this.emit({
            kind: "project_message",
            status: "ok",
            blockId,
            log: `${name} posted in the project chat: “${clipText(posted.content, 180)}”`,
            bubble: block.text,
          });
          return;
        }
        case "message_send": {
          const sent = await this.toolbox.sendDirectMessage(block.to, block.text);
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_messages_send_dm",
            log: `${name} sent a private DM to ${sent.sentTo}: “${clipText(block.text, 160)}”`,
            bubble: null,
          });
          return;
        }
        case "wait": {
          const seconds = Math.min(Math.max(block.seconds, 1), 10);
          this.emit({
            kind: "control",
            status: "info",
            blockId,
            log: `${name} is waiting ${seconds} second${seconds === 1 ? "" : "s"}…`,
            bubble: null,
          });
          await sleep(seconds * 1000);
          return;
        }
        case "stop_agent": {
          this.stopped = true;
          this.finishLogged = true;
          if (!this.hadError && !this.aiFailed && !this.abortRun) {
            this.goalReached = true;
            this.emit({
              kind: "finish",
              status: "goal",
              blockId,
              log: `${name} finished early and reached the goal: “${clipText(this.input.goal, 140)}”.`,
              bubble: "Goal reached!",
            });
          } else {
            this.emit({
              kind: "finish",
              status: "warning",
              blockId,
              log: `${name} finished early, but something needed help, so the goal isn't reached yet.`,
              bubble: "Hmm, I need a little help!",
            });
          }
          return;
        }
        case "if": {
          const check = await this.evaluateCondition(blockId, block.condition);
          if (check === null) return;
          this.emit({
            kind: "control",
            status: "info",
            blockId,
            log: `Checking: ${describeCondition(block.condition)} → ${check ? "yes" : "no"}.`,
            bubble: null,
          });
          await this.executeStack(check ? block.then : block.else);
          return;
        }
        case "repeat": {
          this.emit({
            kind: "control",
            status: "info",
            blockId,
            log: `Repeating ${block.times} time${block.times === 1 ? "" : "s"}.`,
            bubble: null,
          });
          for (let turn = 0; turn < block.times; turn += 1) {
            if (this.stopped || this.abortRun) break;
            await this.executeStack(block.body);
          }
          return;
        }
        case "repeat_until": {
          this.emit({
            kind: "control",
            status: "info",
            blockId,
            log: `Repeating until: ${describeCondition(block.condition)}.`,
            bubble: null,
          });
          let finished = false;
          for (let turn = 0; turn < MAX_REPEAT_UNTIL_TURNS; turn += 1) {
            if (this.stopped || this.abortRun) break;
            this.harnessSteps += 1;
            if (this.harnessSteps > MAX_HARNESS_STEPS) {
              throw new HarnessStepLimitError(
                "This harness used a lot of steps, so I paused it before it could loop forever.",
              );
            }
            const check = await this.evaluateCondition(blockId, block.condition);
            if (check === null) return;
            if (check) {
              finished = true;
              break;
            }
            await this.executeStack(block.body);
          }
          if (!finished && !this.stopped && !this.abortRun) {
            this.emitError(
              blockId,
              `The Repeat until loop went ${MAX_REPEAT_UNTIL_TURNS} times and “${describeCondition(
                block.condition,
              )}” was still not true, so I paused it.`,
            );
          }
          return;
        }
        case "forever": {
          this.emit({
            kind: "control",
            status: "info",
            blockId,
            log: `Looping forever (I'll pause after ${MAX_FOREVER_TURNS} turns in this harness).`,
            bubble: null,
          });
          for (let turn = 0; turn < MAX_FOREVER_TURNS; turn += 1) {
            if (this.stopped || this.abortRun) break;
            await this.executeStack(block.body);
          }
          if (!this.stopped && !this.abortRun) {
            this.emit({
              kind: "control",
              status: "info",
              blockId,
              log: `I paused the Forever loop after ${MAX_FOREVER_TURNS} turns.`,
              bubble: null,
            });
          }
          return;
        }
        case "calendar_add_event": {
          const start = localIsoForDays(timeZone, block.days, block.time);
          const item = await this.toolbox.createCalendarEvent({
            title: block.title,
            start,
            end: null,
            description: `Added by ${name}, a Graize agent.`,
            allDay: false,
          });
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_calendar_add_event",
            log: `Added Calendar event “${block.title}” for ${formatInTimeZone(
              item.starts_at,
              timeZone,
            )}.`,
            bubble: null,
          });
          return;
        }
        case "calendar_add_todo": {
          const due = localIsoForDays(timeZone, block.days, "18:00");
          const item = await this.toolbox.createCalendarTodo({
            title: block.title,
            due,
            description: `Added by ${name}, a Graize agent.`,
          });
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_calendar_add_todo",
            log: `Added Calendar to-do “${block.title}” for ${formatInTimeZone(
              item.starts_at,
              timeZone,
            )}.`,
            bubble: null,
          });
          return;
        }
        case "calendar_complete_todo": {
          const item = await this.toolbox.completeCalendarTodo({ title: block.title });
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_calendar_complete_todo",
            log: `Ticked off Calendar to-do “${item.title}”.`,
            bubble: null,
          });
          return;
        }
        case "calendar_delete": {
          const item = await this.toolbox.deleteCalendarItem({ title: block.title });
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_calendar_delete",
            log: `Removed “${item.title}” from Calendar.`,
            bubble: null,
          });
          return;
        }
        case "notes_create": {
          const note = await this.toolbox.createNote(block.title, block.text);
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_notes_create",
            log: `Made a note called “${note.title}” in Notes.`,
            bubble: null,
          });
          return;
        }
        case "notes_append": {
          let note;
          let created = false;
          try {
            note = await this.toolbox.appendToNote(block.title, block.text);
          } catch (error) {
            if (
              error instanceof AgentActionError &&
              error.message.toLowerCase().includes("couldn't find a note")
            ) {
              note = await this.toolbox.createNote(block.title, block.text);
              created = true;
            } else {
              throw error;
            }
          }
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_notes_append",
            log: created
              ? `Made a new note called “${note.title}” in Notes.`
              : `Added more words to the note “${note.title}”.`,
            bubble: null,
          });
          return;
        }
        case "notes_delete": {
          const note = await this.toolbox.deleteNote(block.title);
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_notes_delete",
            log: `Removed the note “${note.title}” from Notes.`,
            bubble: null,
          });
          return;
        }
        case "clock_set_alarm": {
          const [hour, minute] = block.time.split(":").map(Number);
          const alarm = await this.toolbox.createAlarm({
            label: block.label,
            hour,
            minute,
          });
          this.emit({
            kind: "tool",
            status: "ok",
            blockId,
            toolName: "harness_clock_set_alarm",
            log: `Set an alarm called “${alarm.label}” for ${formatTimeOnly(
              new Date(Date.UTC(2026, 0, 1, alarm.hour, alarm.minute)).toISOString(),
              "UTC",
            )}.`,
            bubble: null,
          });
          return;
        }
      }
    } catch (error) {
      if (error instanceof HarnessStepLimitError) throw error;
      this.emitError(
        blockId,
        `${name} couldn't finish that block: ${errorText(error, "something went wrong.")}`,
      );
    }
  }

  private finalize() {
    if (this.finishLogged) return;
    this.finishLogged = true;
    const success = !this.hadError && !this.aiFailed && !this.abortRun;
    this.goalReached = success;
    if (success) {
      this.emit({
        kind: "finish",
        status: "goal",
        blockId: this.input.startBlock.id,
        log: `${this.input.agent.name} reached the goal: “${clipText(this.input.goal, 140)}”.`,
        bubble: "Goal reached!",
      });
    } else {
      this.emit({
        kind: "finish",
        status: "warning",
        blockId: this.input.startBlock.id,
        log: `${this.input.agent.name} stopped before reaching the goal.${
          this.errorMessage ? ` ${clipText(this.errorMessage, 220)}` : " Fix the red steps and try again."
        }`,
        bubble: "Hmm, I need a little help!",
      });
    }
  }

  private async maybeFallbackChat() {
    if (this.goalReached || this.chatPosts > 0) return;
    const fallbackText = `I couldn't finish my goal yet: ${clipText(
      this.errorMessage || this.summaryText || "I got stuck.",
      280,
    )}`;
    const posted = await this.toolbox.postProjectChatFallback(fallbackText);
    if (posted) {
      this.chatPosts += 1;
      this.emit({
        kind: "project_message",
        status: "warning",
        log: `${this.input.agent.name} posted in the project chat: “${clipText(fallbackText, 180)}”`,
        bubble: fallbackText,
      });
    }
  }

  async run(): Promise<AgentRunOutput> {
    const { agent, startBlock, goal, startTriggerMode, triggerContext } = this.input;
    const hasExplicitAi = hasRunAiBlock(startBlock.body);

    this.emit({
      kind: "trigger",
      status: "info",
      blockId: startBlock.id,
      log: startTriggerMode
        ? `Trigger fired for ${agent.name}: ${clipText(
            triggerContext || startBlock.trigger,
            240,
          )}`
        : `${agent.name} woke up because you pressed Run.`,
      bubble: "On it!",
    });

    try {
      await this.executeStack(startBlock.body);

      // Simple recipes have no AI block: after the manual harness, let DeepSeek
      // work on the Stop when goal automatically.
      if (!this.stopped && !this.abortRun && !hasExplicitAi) {
        await this.executeAiBlock(startBlock.id, true);
      }
    } catch (error) {
      if (error instanceof HarnessStepLimitError || error instanceof AgentActionError) {
        this.emitError(startBlock.id, error.message, "Phew! I need a break.");
      } else {
        console.error("Agent harness failed unexpectedly:", error);
        this.emitError(
          startBlock.id,
          `${agent.name} hit an unexpected problem and stopped.`,
        );
      }
      this.abortRun = true;
    }

    this.finalize();
    await this.maybeFallbackChat();

    const summary =
      this.summaryText ||
      (this.goalReached
        ? `${agent.name} finished the harness.`
        : this.errorMessage || "Stopped before finishing.");

    return {
      events: this.events,
      summary: {
        agentId: agent.id,
        agentName: agent.name,
        goal,
        goalReached: this.goalReached,
        summary,
        actions: this.toolCalls,
        toolCalls: this.toolCalls,
        toolsUsed: TOOL_KEYS.filter((tool) => this.usedTools.has(tool)),
        ...(this.errorMessage && !this.goalReached ? { error: this.errorMessage } : {}),
      },
    };
  }
}

export async function executeAgentRun(input: AgentRunInput): Promise<AgentRunOutput> {
  return new HybridAgentRunner(input).run();
}

// ============================================================
// Project-level helpers used by actions and the trigger engine
// ============================================================

export type RunnableAgent = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
};

export type ProjectWithRunnableAgents = {
  id: string;
  title: string;
};

export type StoredRunInput = Omit<ProjectRunRecord, "id" | "created_at">;

export function buildStoredRun(input: {
  projectId: string;
  agent: { id: string; name: string };
  startBlock: StartWhenBlock | null;
  triggerText: string;
  triggerKind: ProjectRunRecord["trigger_kind"];
  mode: ProjectRunMode;
  goal: string;
  output: AgentRunOutput;
}): StoredRunInput {
  return {
    project_id: input.projectId,
    agent_id: input.agent.id,
    agent_name: input.agent.name,
    trigger_script_id: input.startBlock?.id ?? null,
    trigger_text: input.triggerText,
    trigger_kind: input.triggerKind,
    goal: input.goal,
    goal_reached: input.output.summary.goalReached,
    summary: input.output.summary.summary,
    mode: input.mode,
    events: input.output.events,
    tool_calls: input.output.summary.toolCalls,
  };
}

/** Runs every Start when harness for every agent when the owner presses Run. */
export async function executeManualProjectRun(input: {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  timeZone: string;
  apiKey: string | null;
  project: ProjectWithRunnableAgents;
  agents: RunnableAgent[];
}): Promise<{ result: ProjectRunResult; storedRuns: StoredRunInput[] }> {
  const events: RunEvent[] = [];
  const summaries: AgentRunSummary[] = [];
  const storedRuns: StoredRunInput[] = [];

  for (const agent of input.agents) {
    const starts = agent.scripts.filter(
      (script): script is StartWhenBlock => script.type === "start_when",
    );
    const stop = agent.scripts.find((script) => script.type === "stop_when");
    if (starts.length === 0 || !stop || stop.type !== "stop_when") {
      const message = `${agent.name} needs a Start when block and one Stop when block before it can run.`;
      events.push({
        id: `${agent.id}-${createBlockId()}-invalid`,
        agentId: agent.id,
        agentName: agent.name,
        kind: "error",
        status: "error",
        log: message,
        bubble: "My recipe needs a fix!",
      });
      summaries.push({
        agentId: agent.id,
        agentName: agent.name,
        goal: "",
        goalReached: false,
        summary: message,
        actions: 0,
        toolCalls: 0,
        toolsUsed: [],
        error: message,
      });
      continue;
    }

    for (const start of starts) {
      const output = await executeAgentRun({
        supabase: input.supabase,
        userId: input.userId,
        ownerName: input.ownerName,
        timeZone: input.timeZone,
        apiKey: input.apiKey,
        project: input.project,
        agent: { id: agent.id, name: agent.name, mascot: agent.mascot },
        startBlock: start,
        goal: stop.goal,
        startTriggerMode: false,
        triggerSpec: null,
        triggerContext:
          "The owner pressed Run on the project. Start working on the goal now.",
      });
      events.push(...output.events);
      summaries.push(output.summary);
      storedRuns.push(
        buildStoredRun({
          projectId: input.project.id,
          agent: { id: agent.id, name: agent.name },
          startBlock: start,
          triggerText: start.trigger,
          triggerKind: "manual",
          mode: "manual",
          goal: stop.goal,
          output,
        }),
      );
    }
  }

  const ok =
    summaries.length > 0 &&
    summaries.every((summary) => summary.goalReached) &&
    summaries.every((summary) => !summary.error);

  return {
    result: {
      ok,
      events,
      agents: summaries,
      ...(summaries.length === 0
        ? { error: "This project doesn't have any agents yet." }
        : {}),
    },
    storedRuns,
  };
}

export function friendlyTimeZoneOrServer(value: unknown): string {
  try {
    if (typeof value === "string" && value.trim()) {
      new Intl.DateTimeFormat("en-US", { timeZone: value.trim() }).format(new Date());
      return value.trim();
    }
  } catch {
    // ignore invalid client values
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
