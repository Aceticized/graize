/**
 * Shared agent recipe language for Graize AI projects.
 *
 * An agent holds one or more "Start when" trigger hats and exactly one "Stop
 * when" goal hat. Each Start when hat has a stack of blocks:
 * - Add tools switches which APIs the DeepSeek step may call.
 * - Manual harness blocks (messages, Calendar, Notes, Clock, Wait, If, loops,
 *   Finish up) run deterministically without any LLM processing.
 * - "Let DeepSeek work on my goal" runs the AI tool loop at that exact point.
 *   If a Start stack has no explicit AI block, the AI step runs automatically
 *   after the manual harness blocks finish.
 * The old Say block is intentionally gone; agents speak through real messages.
 */

// ============================================================
// Mascots & tools
// ============================================================

export const MASCOT_IDS = [
  "pip",
  "kitty",
  "froggy",
  "bot",
  "bear",
  "fox",
] as const;

export type MascotId = (typeof MASCOT_IDS)[number];

export const MASCOTS: Record<
  MascotId,
  { id: MascotId; label: string; color: string; softColor: string }
> = {
  pip: { id: "pip", label: "Star", color: "#FFD447", softColor: "#FFF1BE" },
  kitty: { id: "kitty", label: "Kitty", color: "#FF9B7B", softColor: "#FFE5DC" },
  froggy: { id: "froggy", label: "Froggy", color: "#5BD69B", softColor: "#DDF9EE" },
  bot: { id: "bot", label: "Robot", color: "#6EA8FF", softColor: "#E8EEFF" },
  bear: { id: "bear", label: "Bear", color: "#A78BFA", softColor: "#EEE8FF" },
  fox: { id: "fox", label: "Fox", color: "#FFA63D", softColor: "#FFEFD6" },
};

export const TOOL_KEYS = ["calendar", "messages", "notes", "clock", "curio"] as const;
export type ToolKey = (typeof TOOL_KEYS)[number];

export const TOOLS: Record<
  ToolKey,
  { key: ToolKey; label: string; blurb: string }
> = {
  calendar: {
    key: "calendar",
    label: "Calendar",
    blurb: "Events, to-dos, and due dates for the AI step",
  },
  messages: {
    key: "messages",
    label: "Messages",
    blurb: "Private DMs with classmates for the AI step (project chat is always on)",
  },
  notes: {
    key: "notes",
    label: "Notes",
    blurb: "Read and write Markdown notes with the AI step",
  },
  clock: {
    key: "clock",
    label: "Clock",
    blurb: "Timers, stopwatches, and alarms for the AI step",
  },
  curio: {
    key: "curio",
    label: "CurioSearch",
    blurb: "Research the web with CurioSearch during the AI step",
  },
};

export function toolLabelList(tools: readonly ToolKey[]): string {
  const labels = tools.map((tool) => TOOLS[tool].label);
  if (labels.length <= 1) return labels[0] ?? "";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

// ============================================================
// Limits, operators, reporters, categories
// ============================================================

export const MAX_AGENTS_PER_PROJECT = 6;
export const MAX_START_TRIGGERS_PER_AGENT = 6;
export const MAX_BLOCK_DEPTH = 6;
export const MAX_BLOCKS_PER_AGENT = 160;
export const MAX_TRIGGER_LENGTH = 300;
export const MAX_GOAL_LENGTH = 1500;

export type CompareOp =
  | "equals"
  | "not_equals"
  | "contains"
  | "greater_than"
  | "less_than"
  | "is_empty"
  | "is_not_empty";

export const COMPARE_OPS: Record<CompareOp, { label: string; needsValue: boolean }> = {
  equals: { label: "is", needsValue: true },
  not_equals: { label: "is not", needsValue: true },
  contains: { label: "contains", needsValue: true },
  greater_than: { label: "is more than", needsValue: true },
  less_than: { label: "is less than", needsValue: true },
  is_empty: { label: "is empty", needsValue: false },
  is_not_empty: { label: "is not empty", needsValue: false },
};

export const REPORTER_KEYS = [
  "calendar_next_title",
  "calendar_todo_count",
  "calendar_today_count",
  "notes_count",
  "note_content",
  "message_last_any",
  "message_last_from",
  "classmates_count",
  "clock_time",
  "alarms_count",
] as const;

export type ReporterType = (typeof REPORTER_KEYS)[number];

export const REPORTERS: Record<
  ReporterType,
  {
    label: string;
    tool: ToolKey;
    needsArg: boolean;
    argLabel?: string;
    argPlaceholder?: string;
    returns: "text" | "number";
  }
> = {
  calendar_next_title: {
    label: "next event",
    tool: "calendar",
    needsArg: false,
    returns: "text",
  },
  calendar_todo_count: {
    label: "to-dos not done",
    tool: "calendar",
    needsArg: false,
    returns: "number",
  },
  calendar_today_count: {
    label: "plans today",
    tool: "calendar",
    needsArg: false,
    returns: "number",
  },
  notes_count: {
    label: "how many notes",
    tool: "notes",
    needsArg: false,
    returns: "number",
  },
  note_content: {
    label: "note called",
    tool: "notes",
    needsArg: true,
    argLabel: "Note title",
    argPlaceholder: "Note title",
    returns: "text",
  },
  message_last_any: {
    label: "newest message",
    tool: "messages",
    needsArg: false,
    returns: "text",
  },
  message_last_from: {
    label: "last message from",
    tool: "messages",
    needsArg: true,
    argLabel: "Friend's name",
    argPlaceholder: "Friend's name",
    returns: "text",
  },
  classmates_count: {
    label: "how many classmates",
    tool: "messages",
    needsArg: false,
    returns: "number",
  },
  clock_time: {
    label: "time right now",
    tool: "clock",
    needsArg: false,
    returns: "text",
  },
  alarms_count: {
    label: "how many alarms",
    tool: "clock",
    needsArg: false,
    returns: "number",
  },
};

export const REPORTERS_BY_TOOL: Record<ToolKey, ReporterType[]> = {
  calendar: ["calendar_next_title", "calendar_todo_count", "calendar_today_count"],
  messages: ["message_last_any", "message_last_from", "classmates_count"],
  notes: ["notes_count", "note_content"],
  clock: ["clock_time", "alarms_count"],
  curio: [],
};

export type BlockCategory =
  | "events"
  | "tools"
  | "ai"
  | "actions"
  | "control"
  | "calendar"
  | "messages"
  | "notes"
  | "clock";

export const CATEGORY_STYLE: Record<
  BlockCategory,
  { bg: string; fg: string; inner: string; label: string }
> = {
  events: {
    bg: "#FFD447",
    fg: "#2B2A4C",
    inner: "rgba(43, 42, 76, 0.11)",
    label: "Start / Stop",
  },
  tools: {
    bg: "#20B486",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.16)",
    label: "Tools",
  },
  ai: {
    bg: "#2B2A4C",
    fg: "#FFFFFF",
    inner: "rgba(255, 255, 255, 0.14)",
    label: "AI",
  },
  actions: {
    bg: "#4C6FFF",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.18)",
    label: "Do",
  },
  control: {
    bg: "#FF9D3C",
    fg: "#2B2A4C",
    inner: "rgba(43, 42, 76, 0.13)",
    label: "Control",
  },
  calendar: {
    bg: "#3D7DFF",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.18)",
    label: "Calendar",
  },
  messages: {
    bg: "#17A67C",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.18)",
    label: "Messages",
  },
  notes: {
    bg: "#8B6DFF",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.18)",
    label: "Notes",
  },
  clock: {
    bg: "#FF7A59",
    fg: "#FFFFFF",
    inner: "rgba(43, 42, 76, 0.18)",
    label: "Clock",
  },
};

// ============================================================
// Block types
// ============================================================

export type ConditionParseStatus = "ok" | "unparsed" | "needs_key" | "error";

export type Condition = {
  /** Natural-language check written by the kid. DeepSeek parses this. */
  text: string;
  /** Parsed runtime shape used by the deterministic harness. */
  reporter: ReporterType;
  arg: string;
  op: CompareOp;
  value: string;
  /** Friendly explanation of what DeepSeek understood. */
  description?: string;
  parsedHash?: string;
  parseStatus?: ConditionParseStatus;
  parseError?: string;
};

/** Turn an old structured condition into readable text for the semantic UI. */
export function conditionTextFromParts(condition: {
  reporter: ReporterType;
  arg: string;
  op: CompareOp;
  value: string;
}): string {
  const meta = REPORTERS[condition.reporter];
  const left = meta.needsArg
    ? `${meta.label} ${condition.arg ? `"${condition.arg}"` : `"${meta.argPlaceholder ?? "detail"}"`}`
    : meta.label;
  const op = COMPARE_OPS[condition.op];
  if (!op.needsValue) return `${left} ${op.label}`;
  return `${left} ${op.label} "${condition.value || "…"}"`;
}

export function normalizeConditionText(condition: Condition): string {
  return condition.text.trim();
}

export function hashConditionText(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ");
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export type UseToolsBlock = { id: string; type: "use_tools"; tools: ToolKey[] };
export type RunAiBlock = { id: string; type: "run_ai" };
export type ProjectMessageBlock = {
  id: string;
  type: "project_message";
  text: string;
};
export type MessageSendBlock = {
  id: string;
  type: "message_send";
  to: string;
  text: string;
};
export type WaitBlock = { id: string; type: "wait"; seconds: number };
export type StopAgentBlock = { id: string; type: "stop_agent" };
export type CalendarAddEventBlock = {
  id: string;
  type: "calendar_add_event";
  title: string;
  days: number;
  time: string;
};
export type CalendarAddTodoBlock = {
  id: string;
  type: "calendar_add_todo";
  title: string;
  days: number;
};
export type CalendarCompleteTodoBlock = {
  id: string;
  type: "calendar_complete_todo";
  title: string;
};
export type CalendarDeleteBlock = {
  id: string;
  type: "calendar_delete";
  title: string;
};
export type NotesCreateBlock = {
  id: string;
  type: "notes_create";
  title: string;
  text: string;
};
export type NotesAppendBlock = {
  id: string;
  type: "notes_append";
  title: string;
  text: string;
};
export type NotesDeleteBlock = {
  id: string;
  type: "notes_delete";
  title: string;
};
export type ClockSetAlarmBlock = {
  id: string;
  type: "clock_set_alarm";
  label: string;
  time: string;
};
export type IfBlock = {
  id: string;
  type: "if";
  condition: Condition;
  then: StackBlock[];
  else: StackBlock[];
};
export type RepeatBlock = {
  id: string;
  type: "repeat";
  times: number;
  body: StackBlock[];
};
export type RepeatUntilBlock = {
  id: string;
  type: "repeat_until";
  condition: Condition;
  body: StackBlock[];
};
export type ForeverBlock = {
  id: string;
  type: "forever";
  body: StackBlock[];
};

export type StackBlock =
  | UseToolsBlock
  | RunAiBlock
  | ProjectMessageBlock
  | MessageSendBlock
  | WaitBlock
  | StopAgentBlock
  | CalendarAddEventBlock
  | CalendarAddTodoBlock
  | CalendarCompleteTodoBlock
  | CalendarDeleteBlock
  | NotesCreateBlock
  | NotesAppendBlock
  | NotesDeleteBlock
  | ClockSetAlarmBlock
  | IfBlock
  | RepeatBlock
  | RepeatUntilBlock
  | ForeverBlock;

export type StartWhenBlock = {
  id: string;
  type: "start_when";
  trigger: string;
  body: StackBlock[];
};
export type StopWhenBlock = { id: string; type: "stop_when"; goal: string };
export type ScriptBlock = StartWhenBlock | StopWhenBlock;
/** Root list can contain hats plus loose (unattached, non-running) blocks. */
export type AgentScripts = Array<ScriptBlock | StackBlock>;
export type AnyBlock = ScriptBlock | StackBlock;
export type BlockType = AnyBlock["type"];
export type ControlBlock = IfBlock | RepeatBlock | RepeatUntilBlock | ForeverBlock;

export function isControlBlock(block: AnyBlock): block is ControlBlock {
  return (
    block.type === "if" ||
    block.type === "repeat" ||
    block.type === "repeat_until" ||
    block.type === "forever"
  );
}

export function isHatBlock(block: AnyBlock): block is ScriptBlock {
  return block.type === "start_when" || block.type === "stop_when";
}

export function blockCategory(type: BlockType): BlockCategory {
  switch (type) {
    case "start_when":
    case "stop_when":
      return "events";
    case "use_tools":
      return "tools";
    case "run_ai":
      return "ai";
    case "project_message":
    case "message_send":
      return "messages";
    case "wait":
    case "stop_agent":
      return "actions";
    case "if":
    case "repeat":
    case "repeat_until":
    case "forever":
      return "control";
    case "calendar_add_event":
    case "calendar_add_todo":
    case "calendar_complete_todo":
    case "calendar_delete":
      return "calendar";
    case "notes_create":
    case "notes_append":
    case "notes_delete":
      return "notes";
    case "clock_set_alarm":
      return "clock";
  }
}

// ============================================================
// Palette catalog
// ============================================================

export const PALETTE_KINDS = [
  "start_when",
  "stop_when",
  "use_tools",
  "run_ai",
  "project_message",
  "wait",
  "stop_agent",
  "if",
  "repeat",
  "repeat_until",
  "forever",
  "calendar_add_event",
  "calendar_add_todo",
  "calendar_complete_todo",
  "calendar_delete",
  "message_send",
  "notes_create",
  "notes_append",
  "notes_delete",
  "clock_set_alarm",
] as const;

export type PaletteKind = (typeof PALETTE_KINDS)[number];

export type PaletteDef = {
  kind: PaletteKind;
  label: string;
  hint?: string;
};

export const PALETTE_CATEGORIES: Array<{ id: BlockCategory; label: string }> = [
  { id: "events", label: "Start" },
  { id: "tools", label: "Tools" },
  { id: "ai", label: "AI" },
  { id: "actions", label: "Do" },
  { id: "control", label: "Control" },
  { id: "calendar", label: "Calendar" },
  { id: "messages", label: "Messages" },
  { id: "notes", label: "Notes" },
  { id: "clock", label: "Clock" },
];

export const PALETTE_ITEMS: Record<BlockCategory, PaletteDef[]> = {
  events: [
    { kind: "start_when", label: "Start when [trigger]", hint: "Wakes your agent up" },
    { kind: "stop_when", label: "Stop when [goal]", hint: "The one job to finish (only one!)" },
  ],
  tools: [
    {
      kind: "use_tools",
      label: "Add tools from [Calendar] [Messages] [Notes] [Clock] [CurioSearch]",
      hint: "Picks which APIs the AI step may call",
    },
  ],
  ai: [
    {
      kind: "run_ai",
      label: "Let DeepSeek work on my goal",
      hint: "Runs the AI loop right here (automatic at the end if omitted)",
    },
  ],
  actions: [
    { kind: "wait", label: "Wait [1] seconds", hint: "Really waits before the next block" },
    { kind: "stop_agent", label: "Finish up and reach my goal", hint: "Ends the harness and skips the AI step" },
  ],
  control: [
    {
      kind: "if",
      label: "If [plain-English check] then … else …",
      hint: "Write checks like “if I have unfinished to-dos” — AI understands them",
    },
    { kind: "repeat", label: "Repeat [3] times" },
    {
      kind: "repeat_until",
      label: "Repeat until [plain-English check]",
      hint: "Loops until your plain-English check is true",
    },
    { kind: "forever", label: "Forever" },
  ],
  calendar: [
    { kind: "calendar_add_event", label: "Add event [title] in [1] days at [16:00]" },
    { kind: "calendar_add_todo", label: "Add to-do [title] in [0] days" },
    { kind: "calendar_complete_todo", label: "Finish to-do [title]" },
    { kind: "calendar_delete", label: "Remove calendar item [title]" },
  ],
  messages: [
    {
      kind: "project_message",
      label: "Message my project chat [text]",
      hint: "Private to you & your agents · real message, no AI needed",
    },
    {
      kind: "message_send",
      label: "Send private DM to [friend] saying [message]",
      hint: "Real classmate DM, no AI needed",
    },
  ],
  notes: [
    { kind: "notes_create", label: "Make note [title] with [text]" },
    { kind: "notes_append", label: "Add to note [title]: [text]" },
    { kind: "notes_delete", label: "Remove note [title]" },
  ],
  clock: [
    { kind: "clock_set_alarm", label: "Set alarm [label] at [16:00]" },
  ],
};

export const PALETTE_TOOL_REPORTERS: Record<ToolKey, ReporterType[]> = REPORTERS_BY_TOOL;

// ============================================================
// IDs & defaults
// ============================================================

export function createBlockId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createAgentId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  const random = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
  return `${random()}-${random().slice(0, 4)}-4${random().slice(1, 4)}-a${random().slice(1, 4)}-${random()}${random().slice(0, 4)}`;
}

export function defaultUseTools(): ToolKey[] {
  return [...TOOL_KEYS];
}

export function defaultCondition(): Condition {
  return {
    text: "I have unfinished to-dos",
    reporter: "calendar_todo_count",
    arg: "",
    op: "greater_than",
    value: "0",
    description: "You have unfinished to-dos.",
    parseStatus: "unparsed",
  };
}

export function createToolsBlock(tools: readonly ToolKey[] = defaultUseTools()): UseToolsBlock {
  return {
    id: createBlockId(),
    type: "use_tools",
    tools: [...tools],
  };
}

export function createStartBlock(trigger = "I press Run"): StartWhenBlock {
  return {
    id: createBlockId(),
    type: "start_when",
    trigger,
    body: [createToolsBlock()],
  };
}

export function createBlock(kind: PaletteKind): AnyBlock {
  switch (kind) {
    case "start_when":
      return createStartBlock("I press Run");
    case "stop_when":
      return { id: createBlockId(), type: "stop_when", goal: "My job is done" };
    case "use_tools":
      return createToolsBlock();
    case "run_ai":
      return { id: createBlockId(), type: "run_ai" };
    case "project_message":
      return {
        id: createBlockId(),
        type: "project_message",
        text: "Hey! I'm starting on my job now.",
      };
    case "wait":
      return { id: createBlockId(), type: "wait", seconds: 1 };
    case "stop_agent":
      return { id: createBlockId(), type: "stop_agent" };
    case "if":
      return {
        id: createBlockId(),
        type: "if",
        condition: defaultCondition(),
        then: [],
        else: [],
      };
    case "repeat":
      return { id: createBlockId(), type: "repeat", times: 3, body: [] };
    case "repeat_until":
      return {
        id: createBlockId(),
        type: "repeat_until",
        condition: {
          text: "I have more than 2 notes",
          reporter: "notes_count",
          arg: "",
          op: "greater_than",
          value: "2",
          description: "You have more than 2 notes.",
          parseStatus: "unparsed",
        },
        body: [],
      };
    case "forever":
      return { id: createBlockId(), type: "forever", body: [] };
    case "calendar_add_event":
      return {
        id: createBlockId(),
        type: "calendar_add_event",
        title: "Fun event",
        days: 1,
        time: "16:00",
      };
    case "calendar_add_todo":
      return {
        id: createBlockId(),
        type: "calendar_add_todo",
        title: "Finish my homework",
        days: 0,
      };
    case "calendar_complete_todo":
      return {
        id: createBlockId(),
        type: "calendar_complete_todo",
        title: "Finish my homework",
      };
    case "calendar_delete":
      return {
        id: createBlockId(),
        type: "calendar_delete",
        title: "Fun event",
      };
    case "message_send":
      return {
        id: createBlockId(),
        type: "message_send",
        to: "Maya",
        text: "Hi! My agent sent this message.",
      };
    case "notes_create":
      return {
        id: createBlockId(),
        type: "notes_create",
        title: "My agent's note",
        text: "Hello from my agent!",
      };
    case "notes_append":
      return {
        id: createBlockId(),
        type: "notes_append",
        title: "My agent's note",
        text: "Here is something new.",
      };
    case "notes_delete":
      return {
        id: createBlockId(),
        type: "notes_delete",
        title: "My agent's note",
      };
    case "clock_set_alarm":
      return {
        id: createBlockId(),
        type: "clock_set_alarm",
        label: "Homework time",
        time: "16:00",
      };
  }
}

/** A friendly starter recipe for a newly added agent. */
export function createDefaultAgentScripts(): AgentScripts {
  const start = createStartBlock("I press Run");
  const stop: StopWhenBlock = {
    id: createBlockId(),
    type: "stop_when",
    goal: `Help me with my school day. Check my calendar and to-dos, do anything useful you can with the tools I gave you, and post a short update in the project chat. If you could not finish, explain why in the project chat.`,
  };
  return [start, stop];
}

/** The first agent in a brand-new project: a real harness message then the AI step. */
export function createStarterProjectScripts(): AgentScripts {
  const start = createStartBlock("I press Run");
  const hello: ProjectMessageBlock = {
    id: createBlockId(),
    type: "project_message",
    text: "Hey! I'm starting my school-day check now — hang tight!",
  };
  start.body = [createToolsBlock(), hello];
  const stop: StopWhenBlock = {
    id: createBlockId(),
    type: "stop_when",
    goal: `Check my calendar and to-dos for today and the next few days. If I have unfinished to-dos or upcoming events, write a short, cheerful Markdown study plan in a note called "My study plan" and post a summary in the project chat. If I have nothing coming up, just post a short "you're all caught up" message in the project chat.`,
  };
  return [start, stop];
}

// ============================================================
// Tool collection & helper queries
// ============================================================

/** All tools switched on by Add tools blocks anywhere inside these blocks. */
export function collectToolsFromBlocks(blocks: AnyBlock[]): ToolKey[] {
  const found = new Set<ToolKey>();
  const walk = (items: AnyBlock[]) => {
    for (const block of items) {
      if (block.type === "use_tools") {
        for (const tool of block.tools) found.add(tool);
      } else if (block.type === "start_when") {
        walk(block.body);
      } else if (block.type === "if") {
        walk(block.then);
        walk(block.else);
      } else if (
        block.type === "repeat" ||
        block.type === "repeat_until" ||
        block.type === "forever"
      ) {
        walk(block.body);
      }
    }
  };
  walk(blocks);
  return TOOL_KEYS.filter((tool) => found.has(tool));
}

/**
 * Tools for the AI step of a Start when hat: every Add tools block in that
 * harness switches capabilities on, wherever it sits. No Add tools block means
 * all four tools stay enabled.
 */
export function enabledToolsForStart(block: StartWhenBlock): ToolKey[] {
  const found = collectToolsFromBlocks(block.body);
  return found.length > 0 ? found : defaultUseTools();
}

/** True when the manual block tree contains an explicit Let DeepSeek work block. */
export function hasRunAiBlock(blocks: AnyBlock[]): boolean {
  for (const block of blocks) {
    if (block.type === "run_ai") return true;
    if (block.type === "start_when" && hasRunAiBlock(block.body)) return true;
    if (block.type === "if" && (hasRunAiBlock(block.then) || hasRunAiBlock(block.else))) {
      return true;
    }
    if (
      (block.type === "repeat" ||
        block.type === "repeat_until" ||
        block.type === "forever") &&
      hasRunAiBlock(block.body)
    ) {
      return true;
    }
  }
  return false;
}

// ============================================================
// Human-readable descriptions
// ============================================================

export function describeReporter(type: ReporterType, arg = ""): string {
  const meta = REPORTERS[type];
  if (!meta.needsArg) return meta.label;
  const trimmed = arg.trim();
  if (meta.argLabel === "Friend's name") {
    return `${meta.label} ${trimmed ? trimmed : "[friend]"}`;
  }
  return `${meta.label} "${trimmed || `[${meta.argLabel ?? "detail"}]`}"`;
}

export function describeCondition(condition: Condition): string {
  const text = condition.text?.trim();
  if (text) return text;
  const left = describeReporter(condition.reporter, condition.arg);
  const op = COMPARE_OPS[condition.op];
  if (!op.needsValue) return `${left} ${op.label}`;
  return `${left} ${op.label} "${condition.value.trim() || "…"}"`;
}

export function countScriptsByType(scripts: AgentScripts): {
  starts: number;
  stops: number;
} {
  let starts = 0;
  let stops = 0;
  for (const script of scripts) {
    if (script.type === "start_when") starts += 1;
    if (script.type === "stop_when") stops += 1;
  }
  return { starts, stops };
}

export function countAgentBlocks(scripts: AgentScripts): number {
  let count = 0;
  const walk = (blocks: AnyBlock[]) => {
    for (const block of blocks) {
      count += 1;
      if (block.type === "start_when") walk(block.body);
      else if (block.type === "if") {
        walk(block.then);
        walk(block.else);
      } else if (
        block.type === "repeat" ||
        block.type === "repeat_until" ||
        block.type === "forever"
      ) {
        walk(block.body);
      }
    }
  };
  walk(scripts);
  return count;
}

// ============================================================
// Validation
// ============================================================

export type ScriptsValidation =
  | { ok: true; scripts: AgentScripts }
  | { ok: false; error: string };

class BlockValidationError extends Error {}

const BLOCK_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new BlockValidationError(message);
}

function readId(raw: Record<string, unknown>, seen: Set<string>): string {
  const id = raw.id;
  if (typeof id !== "string" || !BLOCK_ID_REGEX.test(id)) {
    fail("One of the blocks has a missing or broken ID. Try removing it and adding it again.");
  }
  if (seen.has(id)) {
    fail("Two blocks have the same ID. Try removing one and adding it again.");
  }
  seen.add(id);
  return id;
}

function readText(
  raw: Record<string, unknown>,
  key: string,
  label: string,
  max: number,
): string {
  const value = raw[key];
  if (typeof value !== "string") fail(`${label} is missing.`);
  const trimmed = value.trim();
  if (!trimmed) fail(`${label} cannot be empty.`);
  if (trimmed.length > max) {
    fail(`${label} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

function readInt(
  raw: Record<string, unknown>,
  key: string,
  label: string,
  min: number,
  max: number,
): number {
  const value = raw[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(`${label} needs a whole number.`);
  }
  if (value < min || value > max) {
    fail(`${label} needs to be between ${min} and ${max}.`);
  }
  return value;
}

function readTime(raw: Record<string, unknown>, key: string, label: string): string {
  const value = raw[key];
  if (typeof value !== "string" || !TIME_REGEX.test(value.trim())) {
    fail(`${label} needs a time like 16:00.`);
  }
  return value.trim();
}

function readTools(raw: Record<string, unknown>): ToolKey[] {
  const value = raw.tools;
  if (!Array.isArray(value)) fail("Pick at least one tool for Add tools.");
  const picked = new Set<ToolKey>();
  for (const item of value) {
    if (typeof item !== "string" || !(TOOL_KEYS as readonly string[]).includes(item)) {
      fail("Add tools can only use Calendar, Messages, Notes, Clock, and CurioSearch.");
    }
    picked.add(item as ToolKey);
  }
  if (picked.size === 0) fail("Pick at least one tool for Add tools.");
  return TOOL_KEYS.filter((tool) => picked.has(tool));
}

function parseCondition(raw: unknown): Condition {
  if (!isRecord(raw)) fail("A check is missing its details.");
  const reporter = raw.reporter;
  if (
    typeof reporter !== "string" ||
    !(REPORTER_KEYS as readonly string[]).includes(reporter)
  ) {
    fail("This check doesn't have a valid parsed meaning yet.");
  }
  const reporterType = reporter as ReporterType;
  const meta = REPORTERS[reporterType];
  const op = raw.op;
  if (typeof op !== "string" || !(op in COMPARE_OPS)) {
    fail("This check doesn't have a valid comparison yet.");
  }
  const opType = op as CompareOp;

  let arg = typeof raw.arg === "string" ? raw.arg.trim() : "";
  if (arg.length > 80) fail("The check detail must be 80 characters or fewer.");
  if (meta.needsArg && !arg) {
    fail(`Fill in "${meta.argPlaceholder ?? "detail"}" for this check.`);
  }
  if (!meta.needsArg) arg = "";

  const opMeta = COMPARE_OPS[opType];
  let value = typeof raw.value === "string" ? raw.value.trim() : "";
  if (opMeta.needsValue) {
    if (!value) fail(`Type something to compare with in the "${opMeta.label}" check.`);
    if (value.length > 200) fail("The compare-with text must be 200 characters or fewer.");
  } else {
    value = "";
  }

  const rawText = typeof raw.text === "string" ? raw.text.trim() : "";
  if (rawText.length > 300) {
    fail("If checks must be 300 characters or fewer.");
  }
  const text =
    rawText ||
    conditionTextFromParts({ reporter: reporterType, arg, op: opType, value });
  const description =
    typeof raw.description === "string" && raw.description.trim()
      ? raw.description.trim().slice(0, 400)
      : undefined;
  const parsedHash =
    typeof raw.parsedHash === "string" && raw.parsedHash.trim()
      ? raw.parsedHash.trim().slice(0, 80)
      : undefined;
  const parseStatus: ConditionParseStatus | undefined =
    raw.parseStatus === "ok" ||
    raw.parseStatus === "unparsed" ||
    raw.parseStatus === "needs_key" ||
    raw.parseStatus === "error"
      ? raw.parseStatus
      : rawText
        ? "unparsed"
        : undefined;
  const parseError =
    typeof raw.parseError === "string" && raw.parseError.trim()
      ? raw.parseError.trim().slice(0, 400)
      : undefined;

  return {
    text,
    reporter: reporterType,
    arg,
    op: opType,
    value,
    ...(description ? { description } : {}),
    ...(parsedHash ? { parsedHash } : {}),
    ...(parseStatus ? { parseStatus } : {}),
    ...(parseError ? { parseError } : {}),
  };
}

type ParseState = { seen: Set<string>; count: number };

function parseBlock(raw: unknown, depth: number, state: ParseState): StackBlock {
  if (!isRecord(raw)) fail("One of the blocks is broken. Try removing it.");
  const id = readId(raw, state.seen);
  const type = raw.type;
  if (typeof type !== "string") fail("One of the blocks is missing its type.");
  if (type === "start_when" || type === "stop_when") {
    fail("Start when and Stop when blocks can only sit at the top of a script.");
  }
  if (type === "say") {
    fail("The Say block was removed. Use “Message my project chat” for a real message.");
  }

  state.count += 1;
  if (state.count > MAX_BLOCKS_PER_AGENT) {
    fail(`This agent has too many blocks (the limit is ${MAX_BLOCKS_PER_AGENT}).`);
  }
  if (depth > MAX_BLOCK_DEPTH) {
    fail("Blocks are nested too deeply. Try taking out a loop or an If.");
  }

  switch (type) {
    case "use_tools":
      return { id, type, tools: readTools(raw) };
    case "run_ai":
      return { id, type };
    case "project_message":
      return {
        id,
        type,
        text: readText(raw, "text", "Project message", 2000),
      };
    case "message_send":
      return {
        id,
        type,
        to: readText(raw, "to", "Message friend", 50),
        text: readText(raw, "text", "Message text", 500),
      };
    case "wait":
      return {
        id,
        type,
        seconds: readInt(raw, "seconds", "Wait seconds", 1, 10),
      };
    case "stop_agent":
      return { id, type };
    case "calendar_add_event":
      return {
        id,
        type,
        title: readText(raw, "title", "Event title", 120),
        days: readInt(raw, "days", "Event days from now", 0, 60),
        time: readTime(raw, "time", "Event time"),
      };
    case "calendar_add_todo":
      return {
        id,
        type,
        title: readText(raw, "title", "To-do title", 120),
        days: readInt(raw, "days", "To-do days from now", 0, 60),
      };
    case "calendar_complete_todo":
      return { id, type, title: readText(raw, "title", "To-do title", 120) };
    case "calendar_delete":
      return { id, type, title: readText(raw, "title", "Calendar item title", 120) };
    case "notes_create":
      return {
        id,
        type,
        title: readText(raw, "title", "Note title", 120),
        text: readText(raw, "text", "Note text", 5000),
      };
    case "notes_append":
      return {
        id,
        type,
        title: readText(raw, "title", "Note title", 120),
        text: readText(raw, "text", "Note text", 5000),
      };
    case "notes_delete":
      return { id, type, title: readText(raw, "title", "Note title", 120) };
    case "clock_set_alarm":
      return {
        id,
        type,
        label: readText(raw, "label", "Alarm name", 80),
        time: readTime(raw, "time", "Alarm time"),
      };
    case "if":
      return {
        id,
        type,
        condition: parseCondition(raw.condition),
        then: parseStackArray(raw.then, depth + 1, state),
        else: parseStackArray(raw.else, depth + 1, state),
      };
    case "repeat":
      return {
        id,
        type,
        times: readInt(raw, "times", "Repeat times", 1, 50),
        body: parseStackArray(raw.body, depth + 1, state),
      };
    case "repeat_until":
      return {
        id,
        type,
        condition: parseCondition(raw.condition),
        body: parseStackArray(raw.body, depth + 1, state),
      };
    case "forever":
      return { id, type, body: parseStackArray(raw.body, depth + 1, state) };
    default:
      fail("One of the blocks is an unknown type. Try removing it.");
  }
}

function parseStackArray(raw: unknown, depth: number, state: ParseState): StackBlock[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail("A stack of blocks is broken. Try removing it and adding it again.");
  return raw.map((item) => parseBlock(item, depth, state));
}

export function validateAgentScripts(raw: unknown): ScriptsValidation {
  try {
    if (!Array.isArray(raw)) {
      fail("The recipe for this agent is broken. Try refreshing the page.");
    }
    if (raw.length < 2) {
      fail("Every agent needs at least one Start when block and one Stop when block.");
    }
    if (raw.length > MAX_BLOCKS_PER_AGENT) {
      fail(`This agent has too many blocks (the limit is ${MAX_BLOCKS_PER_AGENT}).`);
    }

    const seen = new Set<string>();
    const state: ParseState = { seen, count: 0 };
    const scripts: AgentScripts = [];
    let starts = 0;
    let stops = 0;

    for (const item of raw) {
      if (!isRecord(item)) fail("One of the scripts is broken. Try removing it.");

      if (item.type === "start_when") {
        const id = readId(item, seen);
        starts += 1;
        state.count += 1;
        if (state.count > MAX_BLOCKS_PER_AGENT) {
          fail(`This agent has too many blocks (the limit is ${MAX_BLOCKS_PER_AGENT}).`);
        }
        scripts.push({
          id,
          type: "start_when",
          trigger: readText(item, "trigger", "Start when trigger", MAX_TRIGGER_LENGTH),
          body: parseStackArray(item.body, 1, state),
        });
      } else if (item.type === "stop_when") {
        const id = readId(item, seen);
        stops += 1;
        state.count += 1;
        scripts.push({
          id,
          type: "stop_when",
          goal: readText(item, "goal", "Stop when goal", MAX_GOAL_LENGTH),
        });
      } else {
        // Loose (unattached) working blocks are allowed at the top level, just
        // like Scratch: they stay in the workspace but don't run.
        scripts.push(parseBlock(item, 1, state));
      }
    }

    if (starts < 1) {
      fail("Add at least one Start when block so your agent knows when to wake up.");
    }
    if (stops === 0) {
      fail("Add one Stop when block to tell your agent what its goal is.");
    }
    if (stops > 1) {
      fail("An agent can only have one Stop when block.");
    }

    return { ok: true, scripts };
  } catch (error) {
    if (error instanceof BlockValidationError) {
      return { ok: false, error: error.message };
    }
    console.error("Unexpected block validation error:", error);
    return { ok: false, error: "The blocks couldn't be checked. Try saving again." };
  }
}

export function isMascotId(value: unknown): value is MascotId {
  return typeof value === "string" && (MASCOT_IDS as readonly string[]).includes(value);
}
