import type { ToolKey } from "@/lib/projects/blocks";
import type { TriggerKind } from "@/lib/projects/triggers";

export type RunEventKind =
  | "trigger"
  | "tools"
  | "ai"
  | "control"
  | "thinking"
  | "tool"
  | "observation"
  | "project_message"
  | "finish"
  | "error";

export type RunEventStatus = "ok" | "info" | "goal" | "warning" | "error";

export type RunEvent = {
  id: string;
  agentId: string;
  agentName: string;
  kind: RunEventKind;
  status: RunEventStatus;
  blockId?: string;
  /** Friendly line written to the office log. */
  log: string;
  /** Speech bubble text posted in the office. `null` hides the bubble. */
  bubble: string | null;
  toolName?: string;
  /** Extra technical detail for the run history viewer, never required by kids. */
  detail?: string;
};

export type AgentRunSummary = {
  agentId: string;
  agentName: string;
  goal: string;
  goalReached: boolean;
  summary: string;
  actions: number;
  toolCalls: number;
  toolsUsed: ToolKey[];
  error?: string;
  runId?: string;
};

export type ProjectRunResult = {
  ok: boolean;
  events: RunEvent[];
  agents: AgentRunSummary[];
  error?: string;
  runIds?: string[];
};

export type ProjectRunMode = "manual" | "trigger";

export type ProjectRunRecord = {
  id: string;
  project_id: string;
  agent_id: string | null;
  agent_name: string;
  trigger_script_id: string | null;
  trigger_text: string;
  trigger_kind: TriggerKind;
  goal: string;
  goal_reached: boolean;
  summary: string;
  mode: ProjectRunMode;
  events: RunEvent[];
  tool_calls: number;
  created_at: string;
};

/** A background-triggered run returned by the heartbeat/tick action. */
export type TriggeredRunInfo = {
  runId: string;
  projectId: string;
  projectTitle: string;
  agentId: string | null;
  agentName: string;
  agentMascot: string;
  triggerText: string;
  triggerKind: TriggerKind;
  goalReached: boolean;
  summary: string;
  events: RunEvent[];
  toolCalls: number;
};

export type AgentTriggerStatus = {
  agentId: string;
  triggerSpecs: Record<string, import("@/lib/projects/triggers").TriggerParse>;
};

export type TickAgentsResult = {
  ok: boolean;
  checkedAt: string;
  /** Projects whose runs were capped this tick (checked up to 5). */
  runs: TriggeredRunInfo[];
  triggerSpecs: AgentTriggerStatus[];
  error?: string;
};

export type TriggerUpdatesResult = {
  ok: boolean;
  /** Server timestamp to send back as `since` on the next poll. */
  asOf: string;
  /** Whether the persistent server-side scheduler loop is active. */
  schedulerActive: boolean;
  runs: TriggeredRunInfo[];
  error?: string;
};
