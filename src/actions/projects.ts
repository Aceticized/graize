"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  getActionUser,
  getAuthContext,
  requireLocalUserId,
} from "@/lib/auth";
import { resolveDeepSeekKey } from "@/lib/ai-settings";
import { isLocalBackend } from "@/lib/backend";
import { getProjectDetail, getTriggeredRunsSince } from "@/lib/data";
import {
  createAgentId,
  createStarterProjectScripts,
  hashConditionText,
  isMascotId,
  MAX_AGENTS_PER_PROJECT,
  validateAgentScripts,
  type AgentScripts,
  type AnyBlock,
  type Condition,
  type StackBlock,
} from "@/lib/projects/blocks";
import { parseConditionWithDeepSeek } from "@/lib/projects/condition-parser";
import {
  friendlyDeepSeekError,
  isDeepSeekAuthError,
} from "@/lib/deepseek";
import {
  executeManualProjectRun,
  friendlyTimeZoneOrServer,
  type StoredRunInput,
} from "@/lib/projects/runtime";
import type {
  ProjectRunResult,
  TickAgentsResult,
  TriggerUpdatesResult,
} from "@/lib/projects/run-types";
import { isServerSchedulerRunning } from "@/lib/projects/server-scheduler";
import { runAgentTick } from "@/lib/projects/trigger-engine";
import { rememberUserTimeZone } from "@/lib/user-preferences";
import type {
  ActionResult,
  ProjectDraft,
  ProjectDraftAgent,
  ProjectFormState,
  PublishProjectResult,
  RefreshTriggersResult,
  SaveProjectResult,
} from "@/lib/form-state";
import {
  localCreateProject,
  localCreateProjectRun,
  localDeleteProject,
  localDuplicateProject,
  localSaveProject,
  localSetProjectPublished,
} from "@/lib/local/projects";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";
import type { DbClient } from "@/lib/supabase/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const projectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Give your project a name with at least 2 letters.")
    .max(80, "Project names must be 80 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(400, "The description must be 400 characters or fewer."),
});

function projectMetaError(message: string): SaveProjectResult {
  return { ok: false, error: message };
}

type ConditionParser = (
  text: string,
) => Promise<Pick<Condition, "reporter" | "arg" | "op" | "value" | "description">>;

async function resolveDraftConditions(
  draft: ProjectDraft,
  input: {
    supabase: DbClient | null;
    userId: string;
    timeZone: string;
  },
): Promise<ProjectDraft> {
  let parseCondition: ConditionParser | null = null;
  let blockedError: string | null = null;

  try {
    const key = await resolveDeepSeekKey(input.supabase, input.userId);
    if (key) {
      parseCondition = (text) =>
        parseConditionWithDeepSeek({
          apiKey: key.apiKey,
          text,
          timeZone: input.timeZone,
        });
    }
  } catch (error) {
    console.error("Failed to resolve DeepSeek key for condition parsing:", error);
  }

  const cache = new Map<
    string,
    | { ok: true; parsed: Pick<Condition, "reporter" | "arg" | "op" | "value" | "description"> }
    | { ok: false; message: string }
  >();

  async function resolveCondition(condition: Condition): Promise<Condition> {
    const text = condition.text.trim() || "The check is true";
    const hash = hashConditionText(text);
    if (
      condition.parseStatus === "ok" &&
      condition.parsedHash === hash &&
      condition.description
    ) {
      return { ...condition, text };
    }

    if (!parseCondition) {
      return {
        ...condition,
        text,
        parsedHash: hash,
        parseStatus: "needs_key",
        parseError: "Add a DeepSeek key so AI can understand this check.",
      };
    }
    if (blockedError) {
      return {
        ...condition,
        text,
        parsedHash: hash,
        parseStatus: "error",
        parseError: blockedError,
      };
    }

    let cached = cache.get(hash);
    if (!cached) {
      try {
        const parsed = await parseCondition(text);
        cached = { ok: true, parsed };
      } catch (error) {
        const message = friendlyDeepSeekError(error);
        cached = { ok: false, message };
        if (isDeepSeekAuthError(error)) blockedError = message;
      }
      cache.set(hash, cached);
    }

    if (cached.ok) {
      return {
        ...condition,
        text,
        ...cached.parsed,
        parsedHash: hash,
        parseStatus: "ok",
        parseError: undefined,
      };
    }
    return {
      ...condition,
      text,
      parsedHash: hash,
      parseStatus: "error",
      parseError: cached.message,
    };
  }

  function mapBlocks(blocks: StackBlock[]): Promise<StackBlock[]> {
    return Promise.all(
      blocks.map(async (block): Promise<StackBlock> => {
        if (block.type === "if") {
          return {
            ...block,
            condition: await resolveCondition(block.condition),
            then: await mapBlocks(block.then),
            else: await mapBlocks(block.else),
          };
        }
        if (block.type === "repeat_until") {
          return {
            ...block,
            condition: await resolveCondition(block.condition),
            body: await mapBlocks(block.body),
          };
        }
        if (block.type === "repeat" || block.type === "forever") {
          return { ...block, body: await mapBlocks(block.body) };
        }
        return block;
      }),
    );
  }

  async function mapScripts(scripts: AgentScripts): Promise<AgentScripts> {
    const result: AnyBlock[] = [];
    for (const script of scripts) {
      if (script.type === "start_when") {
        result.push({ ...script, body: await mapBlocks(script.body) });
      } else if (script.type === "stop_when") {
        result.push(script);
      } else {
        const [mapped] = await mapBlocks([script]);
        if (mapped) result.push(mapped);
      }
    }
    return result as AgentScripts;
  }

  const agents: ProjectDraft["agents"] = [];
  for (const agent of draft.agents) {
    agents.push({ ...agent, scripts: await mapScripts(agent.scripts) });
  }

  return { ...draft, agents };
}

function revalidateProjectPaths(projectId: string) {
  revalidatePath("/home");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/view`);
  revalidatePath("/profile");
  revalidatePath("/profile/[username]", "page");
}

function validateDraft(
  raw: unknown,
): { ok: true; draft: ProjectDraft } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) {
    return {
      ok: false,
      error: "Your project changes couldn't be read. Refresh and try again.",
    };
  }
  const input = raw as { title?: unknown; description?: unknown; agents?: unknown };

  const meta = projectSchema.safeParse({
    title: typeof input.title === "string" ? input.title : "",
    description: typeof input.description === "string" ? input.description : "",
  });
  if (!meta.success) {
    return {
      ok: false,
      error: meta.error.issues[0]?.message ?? "Check the project name and try again.",
    };
  }

  if (!Array.isArray(input.agents)) {
    return { ok: false, error: "Your project needs at least one agent." };
  }
  if (input.agents.length < 1) {
    return {
      ok: false,
      error: "Your project needs at least one agent. Add one before saving.",
    };
  }
  if (input.agents.length > MAX_AGENTS_PER_PROJECT) {
    return {
      ok: false,
      error: `A project can hold up to ${MAX_AGENTS_PER_PROJECT} agents.`,
    };
  }

  const seenIds = new Set<string>();
  const agents: ProjectDraftAgent[] = [];

  for (let index = 0; index < input.agents.length; index += 1) {
    const rawAgent = input.agents[index];
    if (typeof rawAgent !== "object" || rawAgent === null) {
      return {
        ok: false,
        error: `Agent ${index + 1} couldn't be read. Try removing it and adding it again.`,
      };
    }
    const candidate = rawAgent as {
      id?: unknown;
      name?: unknown;
      mascot?: unknown;
      scripts?: unknown;
    };

    if (typeof candidate.id !== "string" || !UUID_REGEX.test(candidate.id)) {
      return {
        ok: false,
        error: "One of your agents has a broken ID. Refresh the page and try again.",
      };
    }
    if (seenIds.has(candidate.id)) {
      return { ok: false, error: "Two agents have the same ID. Refresh the page and try again." };
    }
    seenIds.add(candidate.id);

    const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    if (!name) {
      return { ok: false, error: `Agent ${index + 1} needs a name.` };
    }
    if (name.length > 40) {
      return { ok: false, error: "Agent names must be 40 characters or fewer." };
    }
    if (!isMascotId(candidate.mascot)) {
      return { ok: false, error: `Pick a look for ${name}.` };
    }

    const scripts = validateAgentScripts(candidate.scripts);
    if (!scripts.ok) {
      return { ok: false, error: `${name}: ${scripts.error}` };
    }

    agents.push({
      id: candidate.id,
      name,
      mascot: candidate.mascot,
      scripts: scripts.scripts,
    });
  }

  return {
    ok: true,
    draft: {
      title: meta.data.title,
      description: meta.data.description,
      agents,
    },
  };
}

// ============================================================
// Create
// ============================================================

export async function createProject(
  _previousState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const parsed = projectSchema.safeParse({
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as ProjectFormState["errors"],
    };
  }

  const { title, description } = parsed.data;
  const firstAgent = {
    id: createAgentId(),
    name: "Pip",
    mascot: "pip" as const,
    scripts: createStarterProjectScripts(),
  };

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    let projectId: string;
    try {
      projectId = await localCreateProject(userId, {
        title,
        description,
        firstAgent,
      });
    } catch (error) {
      console.error("[graize-local] Failed to create project:", error);
      return { message: "We couldn't make your project. Please try again." };
    }

    revalidateProjectPaths(projectId);
    redirect(`/projects/${projectId}`);
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();
  const { data: projectRow, error: projectError } = await supabase
    .from("projects")
    .insert({ owner_id: userId, title, description })
    .select("id")
    .single();

  if (projectError || !projectRow) {
    console.error("Failed to create project:", projectError);
    return { message: "We couldn't make your project. Please try again." };
  }

  const projectId = (projectRow as { id: string }).id;
  const { error: agentError } = await supabase.from("project_agents").insert({
    id: firstAgent.id,
    project_id: projectId,
    name: firstAgent.name,
    mascot: firstAgent.mascot,
    scripts: firstAgent.scripts,
    sort_order: 0,
  });

  if (agentError) {
    console.error("Failed to create first project agent:", agentError);
    await supabase.from("projects").delete().eq("id", projectId).eq("owner_id", userId);
    return { message: "We couldn't make your project. Please try again." };
  }

  revalidateProjectPaths(projectId);
  redirect(`/projects/${projectId}`);
}

// ============================================================
// Save (project info + all agents in one go), then read triggers
// ============================================================

export async function saveProject(
  projectId: string,
  rawDraft: unknown,
  rawTimeZone?: unknown,
): Promise<SaveProjectResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return projectMetaError("That project couldn't be found.");
  }

  const checked = validateDraft(rawDraft);
  if (!checked.ok) return projectMetaError(checked.error);
  const { draft } = checked;
  const updatedAt = new Date().toISOString();
  const timeZone = friendlyTimeZoneOrServer(rawTimeZone);

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const resolvedDraft = await resolveDraftConditions(draft, {
      supabase: null,
      userId,
      timeZone,
    });
    try {
      const saved = await localSaveProject(
        userId,
        projectId,
        { title: resolvedDraft.title, description: resolvedDraft.description },
        resolvedDraft.agents,
      );
      if (!saved) return projectMetaError("That project couldn't be found, or it isn't yours.");
    } catch (error) {
      console.error("[graize-local] Failed to save project:", error);
      return projectMetaError("We couldn't save your project. Please try again.");
    }

    const triggerSpecs = await parseTriggersSafely({
      supabase: null,
      userId,
      ownerName: "",
      projectId,
      timeZone,
    });
    revalidateProjectPaths(projectId);
    return { ok: true, saved: resolvedDraft, updatedAt, triggerSpecs };
  }

  if (!hasSupabaseEnv()) return projectMetaError(SUPABASE_SETUP_MESSAGE);

  const { supabase, userId } = await getActionUser();
  const resolvedDraft = await resolveDraftConditions(draft, {
    supabase,
    userId,
    timeZone,
  });

  const { data: projectRow, error: projectError } = await supabase
    .from("projects")
    .update({ title: resolvedDraft.title, description: resolvedDraft.description })
    .eq("id", projectId)
    .eq("owner_id", userId)
    .select("id")
    .maybeSingle();

  if (projectError || !projectRow) {
    console.error("Failed to save project:", projectError);
    return projectMetaError("That project couldn't be found, or it isn't yours.");
  }

  const { data: existingRows, error: existingError } = await supabase
    .from("project_agents")
    .select("id")
    .eq("project_id", projectId);

  if (existingError) {
    console.error("Failed to read existing project agents:", existingError);
    return projectMetaError("We couldn't save your agents. Please try again.");
  }

  const existingIds = new Set(
    ((existingRows ?? []) as Array<{ id: string }>).map((row) => row.id),
  );
  const incomingIds = new Set(resolvedDraft.agents.map((agent) => agent.id));
  const removedIds = [...existingIds].filter((id) => !incomingIds.has(id));

  if (removedIds.length > 0) {
    const { error: deleteError } = await supabase
      .from("project_agents")
      .delete()
      .eq("project_id", projectId)
      .in("id", removedIds);
    if (deleteError) {
      console.error("Failed to remove project agents:", deleteError);
      return projectMetaError("We couldn't save your agents. Please try again.");
    }
  }

  for (let index = 0; index < resolvedDraft.agents.length; index += 1) {
    const agent = resolvedDraft.agents[index];
    const payload = {
      name: agent.name,
      mascot: agent.mascot,
      scripts: agent.scripts,
      sort_order: index,
    };

    if (existingIds.has(agent.id)) {
      const { error: updateError } = await supabase
        .from("project_agents")
        .update(payload)
        .eq("id", agent.id)
        .eq("project_id", projectId);
      if (updateError) {
        console.error("Failed to update project agent:", updateError);
        return projectMetaError("We couldn't save your agents. Please try again.");
      }
    } else {
      const { error: insertError } = await supabase
        .from("project_agents")
        .insert({ id: agent.id, project_id: projectId, ...payload });
      if (insertError) {
        console.error("Failed to add project agent:", insertError);
        return projectMetaError("We couldn't save your agents. Please try again.");
      }
    }
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", userId)
    .maybeSingle();
  const ownerName = (profileRow as { name?: string } | null)?.name ?? "";

  const triggerSpecs = await parseTriggersSafely({
    supabase,
    userId,
    ownerName,
    projectId,
    timeZone,
  });
  revalidateProjectPaths(projectId);
  return { ok: true, saved: resolvedDraft, updatedAt, triggerSpecs };
}

async function parseTriggersSafely(input: {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  projectId: string;
  timeZone: string;
}) {
  try {
    await rememberUserTimeZone(input.supabase, input.userId, input.timeZone);
    const key = await resolveDeepSeekKey(input.supabase, input.userId);
    const tick = await runAgentTick({
      supabase: input.supabase,
      userId: input.userId,
      ownerName: input.ownerName,
      timeZone: input.timeZone,
      apiKey: key?.apiKey ?? null,
      projectFilter: input.projectId,
      parseOnly: true,
      forceParse: true,
    });
    return tick.result.triggerSpecs;
  } catch (error) {
    console.error("Trigger parsing after save failed:", error);
    return undefined;
  }
}

// ============================================================
// Publish / unpublish
// ============================================================

export async function setProjectPublished(
  projectId: string,
  published: boolean,
): Promise<PublishProjectResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }
  if (typeof published !== "boolean") {
    return { ok: false, error: "Choose whether to publish this project." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const result = await localSetProjectPublished(userId, projectId, published);
      if (!result) {
        return { ok: false, error: "That project couldn't be found, or it isn't yours." };
      }
      revalidateProjectPaths(projectId);
      return {
        ok: true,
        published: result.published,
        publishedAt: result.publishedAt,
      };
    } catch (error) {
      console.error("[graize-local] Failed to publish project:", error);
      return { ok: false, error: "We couldn't update your project. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const publishedAt = published ? new Date().toISOString() : null;
  const { data, error } = await supabase
    .from("projects")
    .update({ published, published_at: publishedAt })
    .eq("id", projectId)
    .eq("owner_id", userId)
    .select("published, published_at")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to publish project:", error);
    return { ok: false, error: "That project couldn't be found, or it isn't yours." };
  }

  const row = data as { published: boolean; published_at: string | null };
  revalidateProjectPaths(projectId);
  return { ok: true, published: row.published, publishedAt: row.published_at };
}

// ============================================================
// Duplicate (File -> Save a copy)
// ============================================================

async function copyProjectForUser(
  projectId: string,
  suffix: "copy" | "remix",
): Promise<{ ok: boolean; projectId?: string; error?: string }> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }

  const copyError =
    suffix === "remix"
      ? "We couldn't remix that project. Please try again."
      : "We couldn't duplicate that project. Please try again.";

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const newId = await localDuplicateProject(userId, projectId, suffix);
      if (!newId) {
        return {
          ok: false,
          error:
            suffix === "remix"
              ? "That project couldn't be found, or it isn't published."
              : "That project couldn't be found, or you can't copy it.",
        };
      }
      revalidateProjectPaths(newId);
      revalidatePath("/profile");
      revalidatePath("/projects");
      return { ok: true, projectId: newId };
    } catch (error) {
      console.error(`[graize-local] Failed to ${suffix} project:`, error);
      return { ok: false, error: copyError };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  try {
    const { data: projectData, error: projectError } = await supabase
      .from("projects")
      .select("title, description, owner_id, published")
      .eq("id", projectId)
      .maybeSingle();
    if (projectError || !projectData) {
      return {
        ok: false,
        error:
          suffix === "remix"
            ? "That project couldn't be found, or it isn't published."
            : "That project couldn't be found, or you can't copy it.",
      };
    }
    const source = projectData as {
      title: string;
      description: string;
      owner_id: string;
      published: boolean;
    };
    if (source.owner_id !== userId && !source.published) {
      return {
        ok: false,
        error:
          suffix === "remix"
            ? "That project couldn't be found, or it isn't published."
            : "That project couldn't be found, or you can't copy it.",
      };
    }
    if (suffix === "remix" && !source.published) {
      return { ok: false, error: "Only published projects can be remixed." };
    }
    const { data: agentsData, error: agentsError } = await supabase
      .from("project_agents")
      .select("name, mascot, scripts, sort_order")
      .eq("project_id", projectId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (agentsError) {
      console.error(`Failed to read project agents for ${suffix}:`, agentsError);
      return { ok: false, error: copyError };
    }
    const { data: newProject, error: insertError } = await supabase
      .from("projects")
      .insert({
        owner_id: userId,
        title: `${source.title} ${suffix}`.slice(0, 80),
        description: source.description,
      })
      .select("id")
      .single();
    if (insertError || !newProject) {
      console.error(`Failed to create ${suffix} project:`, insertError);
      return { ok: false, error: copyError };
    }
    const newId = String((newProject as { id: string }).id);
    const agents = (agentsData ?? []) as Array<{
      name: string;
      mascot: string;
      scripts: unknown;
      sort_order: number;
    }>;
    for (let index = 0; index < agents.length; index += 1) {
      const agent = agents[index];
      const { error: agentError } = await supabase.from("project_agents").insert({
        id: createAgentId(),
        project_id: newId,
        name: agent.name,
        mascot: agent.mascot,
        scripts: Array.isArray(agent.scripts) ? agent.scripts : [],
        trigger_specs: {},
        trigger_state: {},
        sort_order: index,
      });
      if (agentError) {
        console.error(`Failed to copy project agent for ${suffix}:`, agentError);
        await supabase.from("projects").delete().eq("id", newId).eq("owner_id", userId);
        return { ok: false, error: copyError };
      }
    }
    revalidateProjectPaths(newId);
    revalidatePath("/profile");
    revalidatePath("/projects");
    return { ok: true, projectId: newId };
  } catch (error) {
    console.error(`Failed to ${suffix} project:`, error);
    return { ok: false, error: copyError };
  }
}

export async function duplicateProject(
  projectId: string,
): Promise<{ ok: boolean; projectId?: string; error?: string }> {
  return copyProjectForUser(projectId, "copy");
}

export async function remixProject(
  projectId: string,
): Promise<{ ok: boolean; projectId?: string; error?: string }> {
  return copyProjectForUser(projectId, "remix");
}

// ============================================================
// Delete
// ============================================================

export async function deleteProject(projectId: string): Promise<ActionResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { error: "That project couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const deleted = await localDeleteProject(userId, projectId);
    if (!deleted) {
      return { error: "That project couldn't be found, or it isn't yours." };
    }
    revalidatePath("/home");
    revalidatePath("/projects");
    revalidatePath("/messages");
    revalidatePath("/profile");
    revalidatePath("/profile/[username]", "page");
    redirect("/projects");
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .eq("owner_id", userId)
    .select("id");

  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("Failed to delete project:", error);
    return { error: "That project couldn't be found, or it isn't yours." };
  }

  revalidatePath("/home");
  revalidatePath("/projects");
  revalidatePath("/messages");
  revalidatePath("/profile");
  revalidatePath("/profile/[username]", "page");
  redirect("/projects");
}

// ============================================================
// Manual Run (real DeepSeek agent loop on every agent)
// ============================================================

function failedRun(error: string): ProjectRunResult {
  return { ok: false, events: [], agents: [], error };
}

async function persistStoredRun(
  supabase: DbClient | null,
  userId: string,
  stored: StoredRunInput,
): Promise<string | null> {
  if (isLocalBackend()) {
    const record = await localCreateProjectRun(userId, {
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
    return record.id;
  }
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("project_runs")
    .insert(stored)
    .select("id")
    .single();
  if (error || !data) {
    console.error("Failed to save manual project run:", error);
    return null;
  }
  return String((data as { id: string }).id);
}

function toolNameMatches(toolNames: string[], prefix: string): boolean {
  return toolNames.some(
    (name) => name.startsWith(prefix) || name.startsWith(`harness_${prefix}`),
  );
}

function revalidateToolPathsFromEvents(
  projectId: string,
  events: Array<{ toolName?: string; kind: string }>,
) {
  const toolNames = events
    .map((event) => event.toolName ?? "")
    .filter((name) => name.length > 0);
  if (toolNameMatches(toolNames, "calendar_")) revalidatePath("/calendar");
  if (toolNameMatches(toolNames, "notes_")) revalidatePath("/notes");
  if (toolNameMatches(toolNames, "clock_")) revalidatePath("/time");
  if (toolNameMatches(toolNames, "messages_")) revalidatePath("/messages");
  if (events.some((event) => event.kind === "project_message")) {
    revalidatePath("/messages");
    revalidatePath(`/messages/project/${projectId}`);
  }
}

export async function runProject(
  projectId: string,
  options?: { timeZone?: unknown },
): Promise<ProjectRunResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return failedRun("That project couldn't be found.");
  }

  let supabase: DbClient | null = null;
  let userId: string;

  if (isLocalBackend()) {
    userId = await requireLocalUserId();
  } else {
    if (!hasSupabaseEnv()) return failedRun(SUPABASE_SETUP_MESSAGE);
    const actionUser = await getActionUser();
    supabase = actionUser.supabase;
    userId = actionUser.userId;
  }

  // Manual harness blocks run without any LLM, so a missing key is not fatal
  // here. Only the AI step needs the key and reports a friendly error itself.
  const key = await resolveDeepSeekKey(supabase, userId);

  const detail = await getProjectDetail(supabase, projectId, userId);
  if (!detail || !detail.isOwner) {
    return failedRun("Only the owner of this project can run its agents.");
  }

  try {
    const timeZone = friendlyTimeZoneOrServer(options?.timeZone);
    await rememberUserTimeZone(supabase, userId, timeZone);
    const { result, storedRuns } = await executeManualProjectRun({
      supabase,
      userId,
      ownerName: detail.owner.name,
      timeZone,
      apiKey: key?.apiKey ?? null,
      project: { id: detail.project.id, title: detail.project.title },
      agents: detail.agents.map((agent) => ({
        id: agent.id,
        name: agent.name,
        mascot: agent.mascot,
        scripts: agent.scripts,
      })),
    });

    const runIds: string[] = [];
    for (const stored of storedRuns) {
      try {
        const runId = await persistStoredRun(supabase, userId, stored);
        if (runId) runIds.push(runId);
      } catch (error) {
        console.error("Failed to store project run:", error);
      }
    }

    revalidateToolPathsFromEvents(
      projectId,
      result.events.map((event) => ({ toolName: event.toolName, kind: event.kind })),
    );

    return { ...result, runIds };
  } catch (error) {
    console.error("Project run failed:", error);
    return failedRun("Your agents couldn't run right now. Please try again.");
  }
}

// ============================================================
// Heartbeat ticks + trigger parsing refresh
// ============================================================

function emptyTick(error?: string): TickAgentsResult {
  return {
    ok: !error,
    checkedAt: new Date().toISOString(),
    runs: [],
    triggerSpecs: [],
    ...(error ? { error } : {}),
  };
}

export async function tickAgentTriggers(input?: {
  timeZone?: unknown;
  projectId?: unknown;
}): Promise<TickAgentsResult> {
  const context = await getAuthContext();
  if (!context.userId) {
    return emptyTick("You need to be signed in to check triggers.");
  }

  const projectId =
    typeof input?.projectId === "string" && UUID_REGEX.test(input.projectId)
      ? input.projectId
      : undefined;
  const timeZone = friendlyTimeZoneOrServer(input?.timeZone);

  try {
    await rememberUserTimeZone(context.supabase, context.userId, timeZone);
    const key = await resolveDeepSeekKey(context.supabase, context.userId);
    if (!key) {
      // A key is needed to parse/evaluate automatic triggers; the editor calls
      // refreshProjectTriggers so it can still show "needs key" states.
      return emptyTick();
    }
    const { result } = await runAgentTick({
      supabase: context.supabase,
      userId: context.userId,
      ownerName: context.profile?.name ?? "",
      timeZone,
      apiKey: key.apiKey,
      projectFilter: projectId,
      parseOnly: false,
    });

    if (result.runs.length > 0) {
      revalidatePath("/messages");
      for (const run of result.runs) {
        revalidatePath(`/messages/project/${run.projectId}`);
      }
      const toolNames = result.runs.flatMap((run) =>
        run.events.map((event) => event.toolName ?? "").filter(Boolean),
      );
      if (toolNameMatches(toolNames, "calendar_")) revalidatePath("/calendar");
      if (toolNameMatches(toolNames, "notes_")) revalidatePath("/notes");
      if (toolNameMatches(toolNames, "clock_")) revalidatePath("/time");
      if (toolNameMatches(toolNames, "messages_")) revalidatePath("/messages");
    }
    return result;
  } catch (error) {
    console.error("tickAgentTriggers failed:", error);
    return emptyTick("The trigger checker had a problem. It will try again soon.");
  }
}

export async function refreshProjectTriggers(
  projectId: string,
  rawTimeZone?: unknown,
): Promise<RefreshTriggersResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }
  const context = await getAuthContext();
  if (!context.userId) {
    return { ok: false, error: "You need to be signed in." };
  }
  const timeZone = friendlyTimeZoneOrServer(rawTimeZone);
  try {
    await rememberUserTimeZone(context.supabase, context.userId, timeZone);
    const key = await resolveDeepSeekKey(context.supabase, context.userId);
    const { result } = await runAgentTick({
      supabase: context.supabase,
      userId: context.userId,
      ownerName: context.profile?.name ?? "",
      timeZone,
      apiKey: key?.apiKey ?? null,
      projectFilter: projectId,
      parseOnly: true,
      forceParse: true,
    });
    return { ok: true, triggerSpecs: result.triggerSpecs };
  } catch (error) {
    console.error("refreshProjectTriggers failed:", error);
    return {
      ok: false,
      error: "The AI couldn't read the triggers right now. Please try again.",
    };
  }
}

/**
 * Lightweight poll used by the signed-in shell. It returns triggered runs that
 * were completed by the server-side scheduler since the previous poll so the
 * browser can still show "agent ran" toasts without running heartbeat ticks.
 */
export async function fetchTriggerUpdates(
  rawSince?: unknown,
): Promise<TriggerUpdatesResult> {
  const asOf = new Date().toISOString();
  const schedulerActive = isServerSchedulerRunning();
  const context = await getAuthContext();
  if (!context.userId) {
    return {
      ok: false,
      asOf,
      schedulerActive,
      runs: [],
      error: "You need to be signed in.",
    };
  }

  const since =
    typeof rawSince === "string" && !Number.isNaN(Date.parse(rawSince))
      ? rawSince
      : new Date(Date.parse(asOf) - 15_000).toISOString();

  try {
    const runs = await getTriggeredRunsSince(
      context.supabase,
      context.userId,
      since,
      8,
    );
    return { ok: true, asOf, schedulerActive, runs };
  } catch (error) {
    console.error("fetchTriggerUpdates failed:", error);
    return {
      ok: false,
      asOf,
      schedulerActive,
      runs: [],
      error: "Couldn't load trigger updates right now.",
    };
  }
}
