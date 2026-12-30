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
import { getProjectDetail } from "@/lib/data";
import {
  createAgentId,
  createStarterProjectScripts,
  isMascotId,
  MAX_AGENTS_PER_PROJECT,
  validateAgentScripts,
} from "@/lib/projects/blocks";
import {
  executeManualProjectRun,
  friendlyTimeZoneOrServer,
  type StoredRunInput,
} from "@/lib/projects/runtime";
import type { ProjectRunResult, TickAgentsResult } from "@/lib/projects/run-types";
import { runAgentTick } from "@/lib/projects/trigger-engine";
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
    try {
      const saved = await localSaveProject(
        userId,
        projectId,
        { title: draft.title, description: draft.description },
        draft.agents,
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
    return { ok: true, saved: draft, updatedAt, triggerSpecs };
  }

  if (!hasSupabaseEnv()) return projectMetaError(SUPABASE_SETUP_MESSAGE);

  const { supabase, userId } = await getActionUser();

  const { data: projectRow, error: projectError } = await supabase
    .from("projects")
    .update({ title: draft.title, description: draft.description })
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
  const incomingIds = new Set(draft.agents.map((agent) => agent.id));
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

  for (let index = 0; index < draft.agents.length; index += 1) {
    const agent = draft.agents[index];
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
  return { ok: true, saved: draft, updatedAt, triggerSpecs };
}

async function parseTriggersSafely(input: {
  supabase: DbClient | null;
  userId: string;
  ownerName: string;
  projectId: string;
  timeZone: string;
}) {
  try {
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

  try {
    const key = await resolveDeepSeekKey(context.supabase, context.userId);
    if (!key) {
      // Heartbeat stays quiet until a key is added; the editor calls
      // refreshProjectTriggers so it can still show "needs key" states.
      return emptyTick();
    }
    const { result } = await runAgentTick({
      supabase: context.supabase,
      userId: context.userId,
      ownerName: context.profile?.name ?? "",
      timeZone: friendlyTimeZoneOrServer(input?.timeZone),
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
  try {
    const key = await resolveDeepSeekKey(context.supabase, context.userId);
    const { result } = await runAgentTick({
      supabase: context.supabase,
      userId: context.userId,
      ownerName: context.profile?.name ?? "",
      timeZone: friendlyTimeZoneOrServer(rawTimeZone),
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
