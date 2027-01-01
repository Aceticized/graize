import "server-only";

import { randomUUID } from "node:crypto";

import { withLocalUser } from "@/lib/local/db";
import {
  isMascotId,
  type AgentScripts,
  type MascotId,
} from "@/lib/projects/blocks";
import type {
  ProjectRunRecord,
  RunEvent,
  TriggeredRunInfo,
} from "@/lib/projects/run-types";
import {
  parseTriggerMap,
  parseTriggerStateMap,
  type TriggerKind,
} from "@/lib/projects/triggers";
import type {
  Project,
  ProjectAgent,
  ProjectDetail,
  ProjectSummary,
} from "@/lib/types";

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type ProjectRow = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  published: boolean;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function mapProjectRow(row: ProjectRow): Project {
  return {
    id: row.id,
    owner_id: row.owner_id,
    title: row.title,
    description: row.description,
    published: row.published,
    published_at: toIso(row.published_at),
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

const PROJECT_COLUMNS =
  "id, owner_id, title, description, published, published_at, created_at, updated_at";

export async function localListProjectSummaries(
  viewerId: string,
  ownerId: string,
  onlyPublished = false,
): Promise<ProjectSummary[]> {
  return withLocalUser(viewerId, async (db) => {
    const projectsResult = await db.query<ProjectRow>(
      `select ${PROJECT_COLUMNS}
       from public.projects
       where owner_id = $1
         ${onlyPublished ? "and published = true" : ""}
       order by updated_at desc, created_at desc`,
      [ownerId],
    );

    if (projectsResult.rows.length === 0) return [];

    const agentsResult = await db.query<{
      project_id: string;
      mascot: string;
    }>(
      `select project_id, mascot
       from public.project_agents
       where project_id in (
         select id from public.projects
         where owner_id = $1 ${onlyPublished ? "and published = true" : ""}
       )
       order by sort_order asc, created_at asc`,
      [ownerId],
    );

    const agentsByProject = new Map<string, { count: number; mascots: MascotId[] }>();
    for (const row of agentsResult.rows) {
      if (!isMascotId(row.mascot)) continue;
      const entry = agentsByProject.get(row.project_id) ?? { count: 0, mascots: [] };
      entry.count += 1;
      if (!entry.mascots.includes(row.mascot) && entry.mascots.length < 4) {
        entry.mascots.push(row.mascot);
      }
      agentsByProject.set(row.project_id, entry);
    }

    return projectsResult.rows.map((row) => {
      const agents = agentsByProject.get(row.id) ?? { count: 0, mascots: [] };
      return {
        ...mapProjectRow(row),
        agentCount: agents.count,
        mascots: agents.mascots,
      };
    });
  });
}

type DetailRow = ProjectRow & {
  owner_profile_id: string;
  owner_username: string;
  owner_name: string;
  owner_avatar_url: string | null;
};

type AgentRow = {
  id: string;
  project_id: string;
  name: string;
  mascot: string;
  scripts: unknown;
  trigger_specs: unknown;
  trigger_state: unknown;
  sort_order: number | string;
  created_at: Date | string;
  updated_at: Date | string;
};

export async function localGetProjectDetail(
  viewerId: string,
  projectId: string,
): Promise<ProjectDetail | null> {
  return withLocalUser(viewerId, async (db) => {
    const projectResult = await db.query<DetailRow>(
      `select
         p.id, p.owner_id, p.title, p.description, p.published,
         p.published_at, p.created_at, p.updated_at,
         pr.id as owner_profile_id,
         pr.username as owner_username,
         pr.name as owner_name,
         pr.avatar_url as owner_avatar_url
       from public.projects p
       join public.profiles pr on pr.id = p.owner_id
       where p.id = $1`,
      [projectId],
    );

    const row = projectResult.rows[0];
    if (!row) return null;

    const agentsResult = await db.query<AgentRow>(
      `select id, project_id, name, mascot, scripts, trigger_specs, trigger_state,
              sort_order, created_at, updated_at
       from public.project_agents
       where project_id = $1
       order by sort_order asc, created_at asc`,
      [projectId],
    );

    const agents: ProjectAgent[] = agentsResult.rows.map((agentRow) => ({
      id: agentRow.id,
      project_id: agentRow.project_id,
      name: agentRow.name,
      mascot: isMascotId(agentRow.mascot) ? agentRow.mascot : "pip",
      scripts: Array.isArray(agentRow.scripts)
        ? (agentRow.scripts as AgentScripts)
        : [],
      trigger_specs: parseTriggerMap(agentRow.trigger_specs),
      trigger_state: parseTriggerStateMap(agentRow.trigger_state),
      sort_order: Number(agentRow.sort_order),
      created_at: toIso(agentRow.created_at) ?? "",
      updated_at: toIso(agentRow.updated_at) ?? "",
    }));

    return {
      project: mapProjectRow(row),
      owner: {
        id: row.owner_profile_id,
        username: row.owner_username,
        name: row.owner_name,
        avatar_url: row.owner_avatar_url,
      },
      agents,
      isOwner: row.owner_id === viewerId,
    };
  });
}

export type LocalProjectAgentInput = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
};

export async function localCreateProject(
  userId: string,
  input: {
    title: string;
    description: string;
    firstAgent: LocalProjectAgentInput;
  },
): Promise<string> {
  return withLocalUser(userId, async (db) => {
    const projectResult = await db.query<{ id: string }>(
      `insert into public.projects (owner_id, title, description)
       values ($1, $2, $3)
       returning id`,
      [userId, input.title, input.description],
    );
    const projectId = projectResult.rows[0].id;

    try {
      await db.query(
        `insert into public.project_agents
           (id, project_id, name, mascot, scripts, sort_order)
         values ($1, $2, $3, $4, $5::jsonb, 0)`,
        [
          input.firstAgent.id,
          projectId,
          input.firstAgent.name,
          input.firstAgent.mascot,
          JSON.stringify(input.firstAgent.scripts),
        ],
      );
    } catch (error) {
      await db.query("delete from public.projects where id = $1", [projectId]);
      throw error;
    }

    return projectId;
  });
}

export async function localSaveProject(
  userId: string,
  projectId: string,
  meta: { title: string; description: string },
  agents: LocalProjectAgentInput[],
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const ownerCheck = await db.query<{ id: string }>(
      `select id from public.projects where id = $1 and owner_id = $2`,
      [projectId, userId],
    );
    if (!ownerCheck.rows[0]) return false;

    await db.query(
      `update public.projects
       set title = $1, description = $2
       where id = $3 and owner_id = $4`,
      [meta.title, meta.description, projectId, userId],
    );

    const existingResult = await db.query<{ id: string }>(
      `select id from public.project_agents where project_id = $1`,
      [projectId],
    );
    const existingIds = new Set(existingResult.rows.map((row) => row.id));
    const incomingIds = new Set(agents.map((agent) => agent.id));

    for (const oldId of existingIds) {
      if (!incomingIds.has(oldId)) {
        await db.query(
          `delete from public.project_agents where id = $1 and project_id = $2`,
          [oldId, projectId],
        );
      }
    }

    for (let index = 0; index < agents.length; index += 1) {
      const agent = agents[index];
      const scripts = JSON.stringify(agent.scripts);

      if (existingIds.has(agent.id)) {
        await db.query(
          `update public.project_agents
           set name = $1, mascot = $2, scripts = $3::jsonb, sort_order = $4
           where id = $5 and project_id = $6`,
          [agent.name, agent.mascot, scripts, index, agent.id, projectId],
        );
      } else {
        await db.query(
          `insert into public.project_agents
             (id, project_id, name, mascot, scripts, sort_order)
           values ($1, $2, $3, $4, $5::jsonb, $6)`,
          [agent.id, projectId, agent.name, agent.mascot, scripts, index],
        );
      }
    }

    return true;
  });
}

export async function localSetProjectPublished(
  userId: string,
  projectId: string,
  published: boolean,
): Promise<{ published: boolean; publishedAt: string | null } | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{
      published: boolean;
      published_at: Date | string | null;
    }>(
      `update public.projects
       set published = $1,
           published_at = case when $1 then coalesce(published_at, now()) else null end
       where id = $2 and owner_id = $3
       returning published, published_at`,
      [published, projectId, userId],
    );

    const row = result.rows[0];
    if (!row) return null;
    return { published: row.published, publishedAt: toIso(row.published_at) };
  });
}

export async function localDuplicateProject(
  userId: string,
  projectId: string,
  suffix = "copy",
): Promise<string | null> {
  return withLocalUser(userId, async (db) => {
    const projectResult = await db.query<{
      title: string;
      description: string;
    }>(
      `select title, description from public.projects
       where id = $1 and (owner_id = $2 or published = true)`,
      [projectId, userId],
    );
    const source = projectResult.rows[0];
    if (!source) return null;

    const agentsResult = await db.query<{
      name: string;
      mascot: string;
      scripts: unknown;
      trigger_specs: unknown;
      sort_order: number | string;
    }>(
      `select name, mascot, scripts, trigger_specs, sort_order
       from public.project_agents
       where project_id = $1
       order by sort_order asc, created_at asc`,
      [projectId],
    );

    const copyTitle = `${source.title} ${suffix}`.slice(0, 80);
    const newProjectResult = await db.query<{ id: string }>(
      `insert into public.projects (owner_id, title, description)
       values ($1, $2, $3)
       returning id`,
      [userId, copyTitle, source.description],
    );
    const newProjectId = newProjectResult.rows[0].id;

    try {
      for (let index = 0; index < agentsResult.rows.length; index += 1) {
        const agent = agentsResult.rows[index];
        await db.query(
          `insert into public.project_agents
             (id, project_id, name, mascot, scripts, trigger_specs, sort_order)
           values ($1, $2, $3, $4, $5::jsonb, '{}'::jsonb, $6)`,
          [
            randomUUID(),
            newProjectId,
            agent.name,
            agent.mascot,
            JSON.stringify(Array.isArray(agent.scripts) ? agent.scripts : []),
            index,
          ],
        );
      }
    } catch (error) {
      await db.query("delete from public.projects where id = $1", [newProjectId]);
      throw error;
    }

    return newProjectId;
  });
}

export async function localDeleteProject(
  userId: string,
  projectId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.projects
       where id = $1 and owner_id = $2
       returning id`,
      [projectId, userId],
    );
    return result.rows.length > 0;
  });
}

export async function localUpdateAgentTriggerData(
  userId: string,
  agentId: string,
  triggerSpecs: unknown,
  triggerState: unknown,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `update public.project_agents
       set trigger_specs = $1::jsonb, trigger_state = $2::jsonb
       where id = $3
       returning id`,
      [JSON.stringify(triggerSpecs), JSON.stringify(triggerState), agentId],
    );
    return result.rows.length > 0;
  });
}

type RunRow = {
  id: string;
  project_id: string;
  agent_id: string | null;
  agent_name: string;
  trigger_script_id: string | null;
  trigger_text: string;
  trigger_kind: string;
  goal: string;
  goal_reached: boolean;
  summary: string;
  mode: string;
  events: unknown;
  tool_calls: number | string;
  created_at: Date | string;
};

function mapRunRow(row: RunRow): ProjectRunRecord {
  return {
    id: row.id,
    project_id: row.project_id,
    agent_id: row.agent_id,
    agent_name: row.agent_name,
    trigger_script_id: row.trigger_script_id,
    trigger_text: row.trigger_text,
    trigger_kind: row.trigger_kind as TriggerKind,
    goal: row.goal,
    goal_reached: row.goal_reached,
    summary: row.summary,
    mode: row.mode === "trigger" ? "trigger" : "manual",
    events: Array.isArray(row.events) ? (row.events as RunEvent[]) : [],
    tool_calls: Number(row.tool_calls),
    created_at: toIso(row.created_at) ?? "",
  };
}

const RUN_COLUMNS = `id, project_id, agent_id, agent_name, trigger_script_id, trigger_text,
  trigger_kind, goal, goal_reached, summary, mode, events, tool_calls, created_at`;

export async function localCreateProjectRun(
  userId: string,
  input: {
    projectId: string;
    agentId: string | null;
    agentName: string;
    triggerScriptId: string | null;
    triggerText: string;
    triggerKind: TriggerKind;
    goal: string;
    goalReached: boolean;
    summary: string;
    mode: "manual" | "trigger";
    events: RunEvent[];
    toolCalls: number;
  },
): Promise<ProjectRunRecord> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<RunRow>(
      `insert into public.project_runs
         (project_id, agent_id, agent_name, trigger_script_id, trigger_text, trigger_kind,
          goal, goal_reached, summary, mode, events, tool_calls)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
       returning ${RUN_COLUMNS}`,
      [
        input.projectId,
        input.agentId,
        input.agentName,
        input.triggerScriptId,
        input.triggerText,
        input.triggerKind,
        input.goal,
        input.goalReached,
        input.summary,
        input.mode,
        JSON.stringify(input.events),
        input.toolCalls,
      ],
    );
    return mapRunRow(result.rows[0]);
  });
}

export async function localListTriggeredRunsSince(
  userId: string,
  sinceIso: string,
  limit = 10,
): Promise<TriggeredRunInfo[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  return withLocalUser(userId, async (db) => {
    type TriggeredRow = RunRow & {
      project_title: string;
      agent_mascot: string | null;
    };
    const result = await db.query<TriggeredRow>(
      `select r.id, r.project_id, r.agent_id, r.agent_name, r.trigger_script_id,
              r.trigger_text, r.trigger_kind, r.goal, r.goal_reached, r.summary,
              r.mode, r.events, r.tool_calls, r.created_at,
              p.title as project_title,
              pa.mascot as agent_mascot
       from public.project_runs r
       join public.projects p on p.id = r.project_id
       left join public.project_agents pa on pa.id = r.agent_id
       where r.mode = 'trigger'
         and r.created_at > $1
       order by r.created_at asc, r.id asc
       limit $2`,
      [sinceIso, safeLimit],
    );
    return result.rows.map((row) => ({
      runId: row.id,
      projectId: row.project_id,
      projectTitle: row.project_title,
      agentId: row.agent_id,
      agentName: row.agent_name,
      agentMascot:
        row.agent_mascot && isMascotId(row.agent_mascot) ? row.agent_mascot : "pip",
      triggerText: row.trigger_text,
      triggerKind: row.trigger_kind as TriggerKind,
      goalReached: row.goal_reached,
      summary: row.summary,
      events: Array.isArray(row.events) ? (row.events as RunEvent[]) : [],
      toolCalls: Number(row.tool_calls),
    }));
  });
}

export async function localListProjectRuns(
  userId: string,
  projectId: string,
  limit = 12,
): Promise<ProjectRunRecord[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  return withLocalUser(userId, async (db) => {
    const result = await db.query<RunRow>(
      `select ${RUN_COLUMNS}
       from public.project_runs
       where project_id = $1
       order by created_at desc, id desc
       limit $2`,
      [projectId, safeLimit],
    );
    return result.rows.map(mapRunRow);
  });
}
