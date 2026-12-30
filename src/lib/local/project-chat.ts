import "server-only";

import { withLocalUser } from "@/lib/local/db";
import { isMascotId, type MascotId } from "@/lib/projects/blocks";
import type { ProjectChatMessage, ProjectChatSummary } from "@/lib/types";

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type ChatRow = {
  id: number | string;
  project_id: string;
  sender_kind: "owner" | "agent";
  agent_id: string | null;
  sender_name: string;
  content: string;
  created_at: Date | string;
};

function mapChatRow(row: ChatRow): ProjectChatMessage {
  return {
    id: Number(row.id),
    project_id: row.project_id,
    sender_kind: row.sender_kind,
    agent_id: row.agent_id,
    sender_name: row.sender_name,
    content: row.content,
    created_at: toIso(row.created_at) ?? "",
  };
}

const CHAT_COLUMNS = "id, project_id, sender_kind, agent_id, sender_name, content, created_at";

export async function localListProjectChatMessages(
  userId: string,
  projectId: string,
  limit = 200,
): Promise<ProjectChatMessage[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
  return withLocalUser(userId, async (db) => {
    const result = await db.query<ChatRow>(
      `select ${CHAT_COLUMNS}
       from (
         select ${CHAT_COLUMNS}
         from public.project_chat_messages
         where project_id = $1
         order by created_at desc, id desc
         limit $2
       ) recent
       order by recent.created_at asc, recent.id asc`,
      [projectId, safeLimit],
    );
    return result.rows.map(mapChatRow);
  });
}

export async function localFetchNewProjectChatMessages(
  userId: string,
  projectId: string,
  afterId: number,
): Promise<ProjectChatMessage[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<ChatRow>(
      `select ${CHAT_COLUMNS}
       from public.project_chat_messages
       where project_id = $1 and id > $2
       order by id asc
       limit 100`,
      [projectId, afterId],
    );
    return result.rows.map(mapChatRow);
  });
}

export async function localSendProjectChatMessage(
  userId: string,
  input: {
    projectId: string;
    senderKind: "owner" | "agent";
    agentId: string | null;
    senderName: string;
    content: string;
  },
): Promise<ProjectChatMessage> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<ChatRow>(
      `insert into public.project_chat_messages
         (project_id, sender_kind, agent_id, sender_name, content)
       values ($1, $2, $3, $4, $5)
       returning ${CHAT_COLUMNS}`,
      [input.projectId, input.senderKind, input.agentId, input.senderName, input.content],
    );
    return mapChatRow(result.rows[0]);
  });
}

export async function localListProjectChatSummaries(
  userId: string,
): Promise<ProjectChatSummary[]> {
  return withLocalUser(userId, async (db) => {
    type ProjectRow = { id: string; title: string; updated_at: Date | string };
    const projectsResult = await db.query<ProjectRow>(
      `select id, title, updated_at
       from public.projects
       where owner_id = $1
       order by updated_at desc`,
      [userId],
    );
    if (projectsResult.rows.length === 0) return [];

    const agentsResult = await db.query<{ project_id: string; mascot: string }>(
      `select project_id, mascot
       from public.project_agents
       where project_id in (select id from public.projects where owner_id = $1)
       order by sort_order asc, created_at asc`,
      [userId],
    );
    const agentInfo = new Map<string, { count: number; mascots: MascotId[] }>();
    for (const row of agentsResult.rows) {
      if (!isMascotId(row.mascot)) continue;
      const entry = agentInfo.get(row.project_id) ?? { count: 0, mascots: [] };
      entry.count += 1;
      if (!entry.mascots.includes(row.mascot) && entry.mascots.length < 4) {
        entry.mascots.push(row.mascot);
      }
      agentInfo.set(row.project_id, entry);
    }

    type LastRow = {
      project_id: string;
      content: string;
      sender_name: string;
      created_at: Date | string;
    };
    const lastResult = await db.query<LastRow>(
      `select distinct on (m.project_id)
         m.project_id, m.content, m.sender_name, m.created_at
       from public.project_chat_messages m
       where m.project_id in (select id from public.projects where owner_id = $1)
       order by m.project_id, m.created_at desc, m.id desc`,
      [userId],
    );
    const lastByProject = new Map<string, LastRow>();
    for (const row of lastResult.rows) lastByProject.set(row.project_id, row);

    const summaries = projectsResult.rows.map((project) => {
      const agents = agentInfo.get(project.id) ?? { count: 0, mascots: [] };
      const last = lastByProject.get(project.id);
      return {
        summary: {
          projectId: project.id,
          title: project.title,
          agentCount: agents.count,
          mascots: agents.mascots,
          lastMessage: last?.content ?? null,
          lastMessageSenderName: last?.sender_name ?? null,
          lastMessageAt: last ? toIso(last.created_at) : null,
        } satisfies ProjectChatSummary,
        sortTime: Date.parse(last ? toIso(last.created_at) ?? "" : toIso(project.updated_at) ?? "") || 0,
      };
    });

    return summaries.sort((a, b) => b.sortTime - a.sortTime).map((item) => item.summary);
  });
}
