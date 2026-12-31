import "server-only";

import { isLocalBackend } from "@/lib/backend";
import {
  getAlarms,
  getCalendarItems,
  getConversationDetail,
  getConversationSummaries,
  getCountdownTimers,
  getOwnProjectSummaries,
  getProjectChatMessages,
  getProjectDetail,
} from "@/lib/data";
import {
  localCreateProjectRun,
  localUpdateAgentTriggerData,
} from "@/lib/local/projects";
import { friendlyDeepSeekError, isDeepSeekAuthError } from "@/lib/deepseek";
import {
  validateAgentScripts,
  type AgentScripts,
  type MascotId,
  type StartWhenBlock,
  type StopWhenBlock,
} from "@/lib/projects/blocks";
import {
  formatInTimeZone,
  getLocalTimeParts,
} from "@/lib/projects/local-time";
import {
  buildStoredRun,
  executeAgentRun,
  type StoredRunInput,
} from "@/lib/projects/runtime";
import type {
  ProjectRunRecord,
  RunEvent,
  TickAgentsResult,
} from "@/lib/projects/run-types";
import { parseTriggerWithDeepSeek } from "@/lib/projects/trigger-parser";
import {
  emptyTriggerSpec,
  hashTriggerText,
  type TriggerCursor,
  type TriggerParse,
  type TriggerSpec,
} from "@/lib/projects/triggers";
import type { DbClient } from "@/lib/supabase/server";
import type {
  Alarm,
  CalendarItem,
  CountdownTimer,
  ProjectAgent,
  ProjectChatMessage,
} from "@/lib/types";

const MAX_RUNS_PER_TICK = 4;

declare global {
  // Serializes evaluation ticks for the same user in this server process. The
  // background scheduler and manual "Check triggers now" share this lock.
  var __graizeAgentTickLocks: Map<string, Promise<void>> | undefined;
}

async function withUserTickLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const locks = (globalThis.__graizeAgentTickLocks ??= new Map<string, Promise<void>>());
  const previous = locks.get(userId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const settled = next.then(
    () => undefined,
    () => undefined,
  );
  locks.set(userId, settled);
  try {
    return await next;
  } finally {
    if (locks.get(userId) === settled) locks.delete(userId);
  }
}

type IncomingDm = {
  id: number;
  senderName: string;
  senderUsername: string;
  senderId: string;
  content: string;
  createdAt: string;
};

type TickProject = {
  id: string;
  title: string;
  ownerName: string;
};

export type TriggerClaim = {
  project: TickProject;
  agent: ProjectAgent;
  startBlock: StartWhenBlock;
  stopBlock: StopWhenBlock;
  spec: TriggerSpec;
  triggerContext: string;
};

type NormalAgent = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
};

function asScripts(raw: unknown): AgentScripts | null {
  const checked = validateAgentScripts(raw);
  if (checked.ok) return checked.scripts;
  return null;
}

function isAgentMascot(value: string): value is MascotId {
  return ["pip", "kitty", "froggy", "bot", "bear", "fox"].includes(value);
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function clockTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function senderMatches(
  spec: TriggerSpec,
  name: string,
  username?: string,
): boolean {
  const displayName = name.trim();
  const normalizedName = normalize(displayName);
  const firstName = normalize(displayName.split(/\s+/)[0] ?? displayName);

  if (spec.senderPrefix) {
    const prefix = normalize(spec.senderPrefix);
    if (!normalizedName.startsWith(prefix)) return false;
  }
  if (spec.senderName) {
    const wanted = normalize(spec.senderName);
    if (normalizedName !== wanted && firstName !== wanted) return false;
  }
  if (spec.senderUsername) {
    if (!username || normalize(username) !== spec.senderUsername) return false;
  }
  return true;
}

function contentMatches(spec: TriggerSpec, content: string): boolean {
  if (!spec.contentContains) return true;
  return content.toLowerCase().includes(spec.contentContains.toLowerCase());
}

function specFallsBackToUnknown(parse: TriggerParse): TriggerSpec {
  return parse.spec ?? emptyTriggerSpec();
}

export type RunAgentTickInput = {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  timeZone: string;
  apiKey: string | null;
  projectFilter?: string | null;
  parseOnly?: boolean;
  /** Re-parse every trigger, even ones that previously succeeded or failed. */
  forceParse?: boolean;
  /**
   * When true, stop after evaluating and claiming due triggers and return the
   * claims without executing the agent runs. The server scheduler uses this so
   * slow DeepSeek runs never delay the next trigger check.
   */
  deferRuns?: boolean;
};

export type RunAgentTickResult = {
  result: TickAgentsResult;
  storedRuns: ProjectRunRecord[];
  claims: TriggerClaim[];
};

async function persistTriggerRun(
  supabase: DbClient | null,
  userId: string,
  stored: StoredRunInput,
): Promise<ProjectRunRecord | null> {
  if (isLocalBackend()) {
    return localCreateProjectRun(userId, {
      projectId: stored.project_id,
      agentId: stored.agent_id,
      agentName: stored.agent_name,
      triggerScriptId: stored.trigger_script_id,
      triggerText: stored.trigger_text,
      triggerKind: stored.trigger_kind,
      goal: stored.goal,
      goalReached: stored.goal_reached,
      summary: stored.summary,
      mode: stored.mode,
      events: stored.events,
      toolCalls: stored.tool_calls,
    });
  }
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("project_runs")
    .insert(stored)
    .select("*")
    .single();
  if (error || !data) {
    console.error("Failed to save project run:", error);
    return null;
  }
  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    ...stored,
    created_at: String(row.created_at ?? new Date().toISOString()),
  } as ProjectRunRecord;
}

/** Executes already-claimed trigger runs (through the hybrid DeepSeek runner). */
export async function executeTriggerClaims(input: {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  timeZone: string;
  apiKey: string;
  claims: TriggerClaim[];
}): Promise<{ runs: TickAgentsResult["runs"]; storedRuns: ProjectRunRecord[] }> {
  const { supabase, userId, ownerName, timeZone, apiKey, claims } = input;
  const runs: TickAgentsResult["runs"] = [];
  const storedRuns: ProjectRunRecord[] = [];

  for (const claim of claims) {
    try {
      const enabledStart = claim.startBlock;
      const agentForRun: NormalAgent = {
        id: claim.agent.id,
        name: claim.agent.name,
        mascot: isAgentMascot(claim.agent.mascot) ? claim.agent.mascot : "pip",
        scripts: claim.agent.scripts,
      };
      const output = await executeAgentRun({
        supabase,
        userId,
        ownerName,
        timeZone,
        apiKey,
        project: { id: claim.project.id, title: claim.project.title },
        agent: {
          id: agentForRun.id,
          name: agentForRun.name,
          mascot: agentForRun.mascot,
        },
        startBlock: enabledStart,
        goal: claim.stopBlock.goal,
        startTriggerMode: true,
        triggerSpec: claim.spec,
        triggerContext: claim.triggerContext,
      });

      const stored = buildStoredRun({
        projectId: claim.project.id,
        agent: { id: agentForRun.id, name: agentForRun.name },
        startBlock: enabledStart,
        triggerText: enabledStart.trigger,
        triggerKind: claim.spec.kind,
        mode: "trigger",
        goal: claim.stopBlock.goal,
        output,
      });

      let record = await persistTriggerRun(supabase, userId, stored);
      if (!record) {
        record = {
          id: `local-${Date.now()}-${storedRuns.length}`,
          ...stored,
          created_at: new Date().toISOString(),
        };
      }
      storedRuns.push(record);
      runs.push({
        runId: record.id,
        projectId: claim.project.id,
        projectTitle: claim.project.title,
        agentId: agentForRun.id,
        agentName: agentForRun.name,
        agentMascot: agentForRun.mascot,
        triggerText: enabledStart.trigger,
        triggerKind: claim.spec.kind,
        goalReached: output.summary.goalReached,
        summary: output.summary.summary,
        events: output.events as RunEvent[],
        toolCalls: output.summary.toolCalls,
      });
      if (runs.length >= MAX_RUNS_PER_TICK) break;
    } catch (error) {
      console.error("Triggered run failed:", error);
    }
  }

  return { runs, storedRuns };
}

/**
 * Server-side trigger engine (also used by the manual "Check triggers now" and
 * legacy client heartbeat fallback).
 *
 * - When `parseOnly` is true, it only creates/refreshes LLM trigger specs and
 *   returns them (used after Save and after adding an API key).
 * - Otherwise it parses stale triggers, checks every due trigger against real
 *   events, persists cursor state, and runs matching agents through DeepSeek
 *   (or returns claims immediately when `deferRuns` is true).
 */
export async function runAgentTick(input: RunAgentTickInput): Promise<RunAgentTickResult> {
  return withUserTickLock(input.userId, () => runAgentTickUnlocked(input));
}

async function runAgentTickUnlocked(input: RunAgentTickInput): Promise<RunAgentTickResult> {
  const { supabase, userId, ownerName, timeZone, apiKey } = input;
  const now = new Date();
  const nowIso = now.toISOString();
  const localNow = getLocalTimeParts(now, timeZone);
  const parseOnly = Boolean(input.parseOnly);
  const forceParse = Boolean(input.forceParse);

  const summaries = await getOwnProjectSummaries(supabase, userId);
  const filtered = input.projectFilter
    ? summaries.filter((project) => project.id === input.projectFilter)
    : summaries;

  const result: TickAgentsResult = {
    ok: true,
    checkedAt: nowIso,
    runs: [],
    triggerSpecs: [],
  };

  if (filtered.length === 0) {
    return { result, storedRuns: [], claims: [] };
  }

  // Lazy snapshots so ticks with no due automatic triggers don't load everything.
  let incomingDmsPromise: Promise<IncomingDm[]> | null = null;
  const projectChatPromises = new Map<string, Promise<ProjectChatMessage[]>>();
  let timersPromise: Promise<CountdownTimer[]> | null = null;
  let alarmsPromise: Promise<Alarm[]> | null = null;
  let calendarPromise: Promise<CalendarItem[]> | null = null;

  const getIncomingDms = () => {
    if (!incomingDmsPromise) {
      incomingDmsPromise = (async () => {
        const conversations = await getConversationSummaries(supabase, userId);
        const details = await Promise.all(
          conversations.map((conversation) =>
            getConversationDetail(supabase, conversation.conversationId, userId),
          ),
        );
        const rows: IncomingDm[] = [];
        for (const detail of details) {
          if (!detail) continue;
          for (const message of detail.messages) {
            if (message.sender_id === userId) continue;
            rows.push({
              id: message.id,
              senderName: detail.otherUser.name,
              senderUsername: detail.otherUser.username,
              senderId: detail.otherUser.id,
              content: message.content,
              createdAt: message.created_at,
            });
          }
        }
        rows.sort((a, b) => a.id - b.id);
        return rows;
      })();
    }
    return incomingDmsPromise;
  };

  const getProjectChat = (projectId: string) => {
    let promise = projectChatPromises.get(projectId);
    if (!promise) {
      promise = getProjectChatMessages(supabase, projectId, userId, 180);
      projectChatPromises.set(projectId, promise);
    }
    return promise;
  };

  const getTimers = () => {
    if (!timersPromise) timersPromise = getCountdownTimers(supabase, userId);
    return timersPromise;
  };
  const getAlarmsList = () => {
    if (!alarmsPromise) alarmsPromise = getAlarms(supabase, userId);
    return alarmsPromise;
  };
  const getCalendarList = () => {
    if (!calendarPromise) calendarPromise = getCalendarItems(supabase, userId);
    return calendarPromise;
  };

  let parseBlockedError: string | null = null;

  const claimedRuns: TriggerClaim[] = [];

  async function persistAgentState(
    agentId: string,
    specs: Record<string, TriggerParse>,
    state: Record<string, TriggerCursor>,
  ) {
    if (isLocalBackend()) {
      await localUpdateAgentTriggerData(userId, agentId, specs, state);
      return;
    }
    if (!supabase) return;
    const { error } = await supabase
      .from("project_agents")
      .update({ trigger_specs: specs, trigger_state: state })
      .eq("id", agentId);
    if (error) {
      console.error("Failed to save trigger state:", error);
    }
  }

  try {
    for (const summary of filtered) {
      const detail = await getProjectDetail(supabase, summary.id, userId);
      if (!detail || !detail.isOwner) continue;
      const project: TickProject = {
        id: detail.project.id,
        title: detail.project.title,
        ownerName: detail.owner.name || ownerName,
      };

      for (const agent of detail.agents) {
        const scripts = asScripts(agent.scripts);
        const specs: Record<string, TriggerParse> = { ...agent.trigger_specs };
        const state: Record<string, TriggerCursor> = { ...agent.trigger_state };
        let specsChanged = false;
        let stateChanged = false;

        if (!scripts) {
          result.triggerSpecs.push({ agentId: agent.id, triggerSpecs: specs });
          continue;
        }

        const starts = scripts.filter(
          (script): script is StartWhenBlock => script.type === "start_when",
        );
        const stop = scripts.find((script) => script.type === "stop_when");

        // 1. Refresh stale trigger parses with DeepSeek.
        for (const start of starts) {
          const hash = hashTriggerText(start.trigger);
          const existing = specs[start.id];
          const stale =
            forceParse ||
            !existing ||
            existing.hash !== hash ||
            (existing.status === "needs_key" && Boolean(apiKey));

          if (!stale) continue;

          if (!apiKey) {
            specs[start.id] = {
              hash,
              spec: emptyTriggerSpec(),
              status: "needs_key",
              parsedAt: null,
            };
            delete state[start.id];
            specsChanged = true;
            stateChanged = true;
            continue;
          }

          if (parseBlockedError) {
            specs[start.id] = {
              hash,
              spec: emptyTriggerSpec(),
              status: "error",
              error: parseBlockedError,
              parsedAt: nowIso,
            };
            delete state[start.id];
            specsChanged = true;
            stateChanged = true;
            continue;
          }

          try {
            const parsedSpec = await parseTriggerWithDeepSeek({
              apiKey,
              trigger: start.trigger,
              now,
              timeZone,
            });
            specs[start.id] = {
              hash,
              spec: parsedSpec,
              status: "ok",
              parsedAt: nowIso,
            };
            delete state[start.id];
            specsChanged = true;
            stateChanged = true;
          } catch (error) {
            const message = friendlyDeepSeekError(error);
            specs[start.id] = {
              hash,
              spec: emptyTriggerSpec(),
              status: "error",
              error: message,
              parsedAt: nowIso,
            };
            delete state[start.id];
            specsChanged = true;
            stateChanged = true;
            if (isDeepSeekAuthError(error)) {
              // Don't hammer the API with the same rejected key for every trigger.
              parseBlockedError = message;
            }
          }
        }

        // 2. Evaluate due automatic triggers against live events.
        if (!parseOnly && apiKey && stop && stop.type === "stop_when") {
          const localProjectChat = await getProjectChat(project.id);

          for (const start of starts) {
            const parse = specs[start.id];
            if (!parse || parse.status !== "ok") continue;
            const spec = specFallsBackToUnknown(parse);
            if (
              spec.kind === "manual" ||
              spec.kind === "unknown"
            ) {
              continue;
            }

            const cursor: TriggerCursor = { ...(state[start.id] ?? {}) };
            const baselineIso = parse.parsedAt ?? nowIso;
            let fired = false;
            let triggerContext = "";
            const canClaim = claimedRuns.length < MAX_RUNS_PER_TICK;

            const shouldClaim = (context: string) => {
              if (!fired) {
                fired = true;
                triggerContext = context;
              }
            };

            switch (spec.kind) {
              case "direct_message": {
                const incoming = await getIncomingDms();
                const maxId = incoming.reduce((highest, row) => Math.max(highest, row.id), 0);
                const baselineMs = Date.parse(baselineIso);
                const candidates = incoming.filter((row) =>
                  cursor.lastDirectMessageId !== undefined
                    ? row.id > cursor.lastDirectMessageId
                    : Date.parse(row.createdAt) > baselineMs,
                );
                const matches = candidates.filter(
                  (row) =>
                    senderMatches(spec, row.senderName, row.senderUsername) &&
                    contentMatches(spec, row.content),
                );
                if (matches.length > 0) {
                  const lines = matches.slice(-3).map(
                    (row) =>
                      `${row.senderName} (@${row.senderUsername}) wrote: “${row.content.slice(0, 500)}”`,
                  );
                  shouldClaim(
                    `A matching private DM arrived for the owner.\n${lines.join("\n")}\n${
                      spec.description
                    }`,
                  );
                }
                cursor.lastDirectMessageId = Math.max(cursor.lastDirectMessageId ?? 0, maxId);
                break;
              }

              case "project_message": {
                const maxId = localProjectChat.reduce(
                  (highest, row) => Math.max(highest, row.id),
                  0,
                );
                const baselineMs = Date.parse(baselineIso);
                const candidates = localProjectChat.filter((row) => {
                  if (row.agent_id === agent.id) return false; // ignore own messages
                  const inWindow =
                    cursor.lastProjectMessageId !== undefined
                      ? row.id > cursor.lastProjectMessageId
                      : Date.parse(row.created_at) > baselineMs;
                  if (!inWindow) return false;
                  if (spec.source === "owner" && row.sender_kind !== "owner") return false;
                  if (spec.source === "agent" && row.sender_kind !== "agent") return false;
                  if (!senderMatches(spec, row.sender_name)) return false;
                  return contentMatches(spec, row.content);
                });
                if (candidates.length > 0) {
                  const lines = candidates.slice(-3).map(
                    (row) =>
                      `${row.sender_name}${row.sender_kind === "owner" ? " (owner)" : " (agent)"} wrote: “${row.content.slice(0, 500)}”`,
                  );
                  shouldClaim(
                    `A matching message appeared in the project group chat "${project.title}".\n${lines.join(
                      "\n",
                    )}\n${spec.description}`,
                  );
                }
                cursor.lastProjectMessageId = Math.max(
                  cursor.lastProjectMessageId ?? 0,
                  maxId,
                );
                break;
              }

              case "clock_time": {
                if (!spec.time) break;
                const dateOk = !spec.date || spec.date === localNow.dateKey;
                const daysOk =
                  !spec.daysOfWeek ||
                  spec.daysOfWeek.length === 0 ||
                  spec.daysOfWeek.includes(localNow.weekday);
                const key = `${localNow.dateKey}T${localNow.timeKey}`;
                if (
                  dateOk &&
                  daysOk &&
                  localNow.timeKey === spec.time &&
                  cursor.lastClockKey !== key
                ) {
                  cursor.lastClockKey = key;
                  shouldClaim(
                    `The local clock just reached ${localNow.timeKey} (${localNow.timeLabel}) on ${localNow.dateLabel} in ${localNow.timeZone}. ${spec.description}`,
                  );
                }
                break;
              }

              case "alarm_ring": {
                const alarms = await getAlarmsList();
                const matches = alarms.filter((alarm) => {
                  if (!alarm.enabled) return false;
                  const time = clockTime(alarm.hour, alarm.minute);
                  if (spec.time && spec.time !== time) return false;
                  if (
                    spec.alarmLabelContains &&
                    !(alarm.label ?? "").toLowerCase().includes(spec.alarmLabelContains.toLowerCase())
                  ) {
                    return false;
                  }
                  return time === localNow.timeKey;
                });
                if (matches.length > 0 && cursor.lastAlarmDay !== localNow.dateKey) {
                  cursor.lastAlarmDay = localNow.dateKey;
                  const alarm = matches[0];
                  shouldClaim(
                    `The alarm “${alarm.label || "Alarm"}” went off at ${clockTime(
                      alarm.hour,
                      alarm.minute,
                    )} (${localNow.timeLabel}) on ${localNow.dateLabel}. ${spec.description}`,
                  );
                }
                break;
              }

              case "timer_finished": {
                const timers = await getTimers();
                const startMs = Date.parse(cursor.lastTimerCheckAt ?? baselineIso);
                const due = timers
                  .filter((timer) => {
                    const endsMs = Date.parse(timer.ends_at);
                    return (
                      endsMs > startMs &&
                      endsMs <= now.getTime() &&
                      (spec.durationSeconds === null ||
                        timer.duration_seconds === spec.durationSeconds)
                    );
                  })
                  .sort((a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at));
                if (due.length > 0) {
                  const timer = due[due.length - 1];
                  shouldClaim(
                    `The countdown timer “${timer.label}” (${timer.duration_seconds} seconds) finished at ${formatInTimeZone(
                      timer.ends_at,
                      localNow.timeZone,
                    )}. ${spec.description}`,
                  );
                }
                cursor.lastTimerCheckAt = nowIso;
                break;
              }

              case "calendar_event_start":
              case "task_due": {
                const items = await getCalendarList();
                const startMs = Date.parse(cursor.lastCalendarCheckAt ?? baselineIso);
                const due = items.filter((item) => {
                  const when = Date.parse(item.starts_at);
                  if (!(when > startMs && when <= now.getTime())) return false;
                  if (spec.kind === "calendar_event_start" && item.kind !== "event") return false;
                  if (spec.kind === "task_due") {
                    if (item.kind !== "task" || item.completed) return false;
                  }
                  if (
                    spec.titleContains &&
                    !item.title.toLowerCase().includes(spec.titleContains.toLowerCase())
                  ) {
                    return false;
                  }
                  return true;
                });
                if (due.length > 0) {
                  const item = due[due.length - 1];
                  shouldClaim(
                    spec.kind === "calendar_event_start"
                      ? `The Calendar event “${item.title}” started at ${formatInTimeZone(
                          item.starts_at,
                          localNow.timeZone,
                        )}. ${spec.description}`
                      : `The Calendar to-do “${item.title}” is due at ${formatInTimeZone(
                          item.starts_at,
                          localNow.timeZone,
                        )}. ${spec.description}`,
                  );
                }
                cursor.lastCalendarCheckAt = nowIso;
                break;
              }

            }

            cursor.lastCheckedAt = nowIso;
            state[start.id] = cursor;
            stateChanged = true;

            if (fired && canClaim) {
              claimedRuns.push({
                project,
                agent,
                startBlock: start,
                stopBlock: stop,
                spec,
                triggerContext,
              });
            }
          }
        }

        if (specsChanged || stateChanged) {
          await persistAgentState(agent.id, specs, state);
        }
        result.triggerSpecs.push({ agentId: agent.id, triggerSpecs: specs });
      }
    }
  } catch (error) {
    console.error("Trigger tick failed:", error);
    result.ok = false;
    result.error = "The trigger checker had a problem. It will try again soon.";
  }

  if (parseOnly) {
    return { result, storedRuns: [], claims: [] };
  }

  if (input.deferRuns) {
    return { result, storedRuns: [], claims: claimedRuns };
  }

  // 3. Run claimed agents through the real DeepSeek loop.
  if (!apiKey) {
    return { result, storedRuns: [], claims: claimedRuns };
  }
  const { runs, storedRuns } = await executeTriggerClaims({
    supabase,
    userId,
    ownerName,
    timeZone,
    apiKey,
    claims: claimedRuns,
  });
  result.runs.push(...runs);
  return { result, storedRuns, claims: claimedRuns };
}
