import "server-only";

import { withLocalUser } from "@/lib/local/db";
import { isMascotId, type MascotId } from "@/lib/projects/blocks";
import type {
  CommunityProjectSummary,
  ProjectComment,
  ProjectSocialState,
  StarredProjectSummary,
} from "@/lib/types";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type CommentJoinRow = {
  id: string;
  project_id: string;
  content: string;
  created_at: Date | string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
};

function mapCommentRow(row: CommentJoinRow): ProjectComment {
  return {
    id: row.id,
    project_id: row.project_id,
    author_id: row.author_id,
    author_username: row.author_username,
    author_name: row.author_name,
    author_avatar_url: row.author_avatar_url,
    content: row.content,
    created_at: toIso(row.created_at),
  };
}

export async function localGetProjectSocial(
  viewerId: string,
  projectId: string,
): Promise<ProjectSocialState> {
  return withLocalUser(viewerId, async (db) => {
    const [commentsResult, likeCountResult, viewerLikeResult, viewerStarResult] =
      await Promise.all([
        db.query<CommentJoinRow>(
          `select c.id, c.project_id, c.content, c.created_at,
                  p.id as author_id,
                  p.username as author_username,
                  p.name as author_name,
                  p.avatar_url as author_avatar_url
           from public.project_comments c
           join public.profiles p on p.id = c.author_id
           where c.project_id = $1
           order by c.created_at asc, c.id asc`,
          [projectId],
        ),
        db.query<{ count: number | string }>(
          `select count(*)::int as count
           from public.project_likes
           where project_id = $1`,
          [projectId],
        ),
        db.query<{ project_id: string }>(
          `select project_id from public.project_likes
           where project_id = $1 and user_id = $2`,
          [projectId, viewerId],
        ),
        db.query<{ project_id: string }>(
          `select ps.project_id
           from public.project_stars ps
           join public.projects p on p.id = ps.project_id
           where ps.project_id = $1
             and ps.user_id = $2
             and (p.published = true or p.owner_id = $2)`,
          [projectId, viewerId],
        ),
      ]);

    const comments = commentsResult.rows.map(mapCommentRow);
    return {
      likeCount: Number(likeCountResult.rows[0]?.count ?? 0),
      commentCount: comments.length,
      viewerLiked: viewerLikeResult.rows.length > 0,
      viewerStarred: viewerStarResult.rows.length > 0,
      comments,
    };
  });
}

export async function localToggleProjectLike(
  viewerId: string,
  projectId: string,
): Promise<{ ok: true; liked: boolean; likeCount: number } | { ok: false; error: string }> {
  return withLocalUser(viewerId, async (db) => {
    const projectResult = await db.query<{ owner_id: string; published: boolean }>(
      `select owner_id, published from public.projects where id = $1`,
      [projectId],
    );
    const project = projectResult.rows[0];
    if (!project) return { ok: false as const, error: "That project couldn't be found." };
    if (!project.published) {
      return { ok: false as const, error: "Only published projects can be liked." };
    }
    if (project.owner_id === viewerId) {
      return { ok: false as const, error: "You can't like your own project." };
    }

    const existing = await db.query<{ project_id: string }>(
      `select project_id from public.project_likes
       where project_id = $1 and user_id = $2`,
      [projectId, viewerId],
    );

    let liked: boolean;
    if (existing.rows.length > 0) {
      await db.query(
        `delete from public.project_likes where project_id = $1 and user_id = $2`,
        [projectId, viewerId],
      );
      liked = false;
    } else {
      await db.query(
        `insert into public.project_likes (project_id, user_id)
         values ($1, $2)
         on conflict (project_id, user_id) do nothing`,
        [projectId, viewerId],
      );
      liked = true;
    }

    const countResult = await db.query<{ count: number | string }>(
      `select count(*)::int as count from public.project_likes where project_id = $1`,
      [projectId],
    );
    return { ok: true as const, liked, likeCount: Number(countResult.rows[0]?.count ?? 0) };
  });
}

export async function localToggleProjectStar(
  viewerId: string,
  projectId: string,
): Promise<{ ok: true; starred: boolean } | { ok: false; error: string }> {
  return withLocalUser(viewerId, async (db) => {
    const projectResult = await db.query<{ owner_id: string; published: boolean }>(
      `select owner_id, published from public.projects where id = $1`,
      [projectId],
    );
    const project = projectResult.rows[0];
    if (!project) return { ok: false as const, error: "That project couldn't be found." };
    if (!project.published) {
      return { ok: false as const, error: "Only published projects can be starred." };
    }
    if (project.owner_id === viewerId) {
      return { ok: false as const, error: "You can't star your own project." };
    }

    const existing = await db.query<{ project_id: string }>(
      `select project_id from public.project_stars
       where project_id = $1 and user_id = $2`,
      [projectId, viewerId],
    );

    let starred: boolean;
    if (existing.rows.length > 0) {
      await db.query(
        `delete from public.project_stars where project_id = $1 and user_id = $2`,
        [projectId, viewerId],
      );
      starred = false;
    } else {
      await db.query(
        `insert into public.project_stars (project_id, user_id)
         values ($1, $2)
         on conflict (project_id, user_id) do nothing`,
        [projectId, viewerId],
      );
      starred = true;
    }

    return { ok: true as const, starred };
  });
}

export async function localAddProjectComment(
  viewerId: string,
  projectId: string,
  content: string,
): Promise<{ ok: true; comment: ProjectComment; commentCount: number } | { ok: false; error: string }> {
  return withLocalUser(viewerId, async (db) => {
    const projectResult = await db.query<{ published: boolean }>(
      `select published from public.projects where id = $1`,
      [projectId],
    );
    const project = projectResult.rows[0];
    if (!project) return { ok: false as const, error: "That project couldn't be found." };
    if (!project.published) {
      return { ok: false as const, error: "Only published projects can be commented on." };
    }

    const profileResult = await db.query<{
      id: string;
      username: string;
      name: string;
      avatar_url: string | null;
    }>(`select id, username, name, avatar_url from public.profiles where id = $1`, [viewerId]);
    const profile = profileResult.rows[0];
    if (!profile) return { ok: false as const, error: "Your profile couldn't be found." };

    const insertResult = await db.query<{
      id: string;
      project_id: string;
      content: string;
      created_at: Date | string;
    }>(
      `insert into public.project_comments (project_id, author_id, content)
       values ($1, $2, $3)
       returning id, project_id, content, created_at`,
      [projectId, viewerId, content],
    );
    const row = insertResult.rows[0];

    const countResult = await db.query<{ count: number | string }>(
      `select count(*)::int as count from public.project_comments where project_id = $1`,
      [projectId],
    );

    return {
      ok: true as const,
      comment: {
        id: row.id,
        project_id: row.project_id,
        author_id: profile.id,
        author_username: profile.username,
        author_name: profile.name,
        author_avatar_url: profile.avatar_url,
        content: row.content,
        created_at: toIso(row.created_at),
      },
      commentCount: Number(countResult.rows[0]?.count ?? 0),
    };
  });
}

export async function localDeleteProjectComment(
  viewerId: string,
  projectId: string,
  commentId: string,
): Promise<boolean> {
  return withLocalUser(viewerId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.project_comments
       where id = $1 and project_id = $2
       returning id`,
      [commentId, projectId],
    );
    return result.rows.length > 0;
  });
}

type SummaryRow = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  published: boolean;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  owner_profile_id: string;
  owner_username: string;
  owner_name: string;
  owner_avatar_url: string | null;
  starred_at?: Date | string;
};

async function loadAgentInfo(
  db: { query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }> },
  projectIds: string[],
): Promise<Map<string, { count: number; mascots: MascotId[] }>> {
  const map = new Map<string, { count: number; mascots: MascotId[] }>();
  if (projectIds.length === 0) return map;
  const result = await db.query<{ project_id: string; mascot: string }>(
    `select project_id, mascot
     from public.project_agents
     where project_id = any($1::uuid[])
     order by sort_order asc, created_at asc`,
    [projectIds],
  );
  for (const row of result.rows) {
    if (!isMascotId(row.mascot)) continue;
    const entry = map.get(row.project_id) ?? { count: 0, mascots: [] };
    entry.count += 1;
    if (!entry.mascots.includes(row.mascot) && entry.mascots.length < 4) {
      entry.mascots.push(row.mascot);
    }
    map.set(row.project_id, entry);
  }
  return map;
}

export async function localListStarredProjects(
  viewerId: string,
): Promise<StarredProjectSummary[]> {
  return withLocalUser(viewerId, async (db) => {
    const result = await db.query<SummaryRow>(
      `select p.id, p.owner_id, p.title, p.description, p.published,
              p.published_at, p.created_at, p.updated_at,
              pr.id as owner_profile_id,
              pr.username as owner_username,
              pr.name as owner_name,
              pr.avatar_url as owner_avatar_url,
              ps.created_at as starred_at
       from public.project_stars ps
       join public.projects p on p.id = ps.project_id
       join public.profiles pr on pr.id = p.owner_id
       where ps.user_id = $1
         and p.published = true
       order by ps.created_at desc`,
      [viewerId],
    );
    if (result.rows.length === 0) return [];
    const agentInfo = await loadAgentInfo(
      db,
      result.rows.map((row) => row.id),
    );
    return result.rows.map((row) => {
      const agents = agentInfo.get(row.id) ?? { count: 0, mascots: [] };
      return {
        id: row.id,
        owner_id: row.owner_id,
        title: row.title,
        description: row.description,
        published: row.published,
        published_at: row.published_at ? toIso(row.published_at) : null,
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
        agentCount: agents.count,
        mascots: agents.mascots,
        owner: {
          id: row.owner_profile_id,
          username: row.owner_username,
          name: row.owner_name,
          avatar_url: row.owner_avatar_url,
        },
        starred_at: toIso(row.starred_at ?? row.created_at),
      };
    });
  });
}

export async function localListCommunityProjects(
  viewerId: string,
  limit = 12,
): Promise<CommunityProjectSummary[]> {
  const safeLimit = Math.max(1, Math.min(24, Math.trunc(limit)));
  return withLocalUser(viewerId, async (db) => {
    const result = await db.query<SummaryRow>(
      `select p.id, p.owner_id, p.title, p.description, p.published,
              p.published_at, p.created_at, p.updated_at,
              pr.id as owner_profile_id,
              pr.username as owner_username,
              pr.name as owner_name,
              pr.avatar_url as owner_avatar_url
       from public.projects p
       join public.profiles pr on pr.id = p.owner_id
       where p.published = true
         and p.owner_id <> $1
       order by p.published_at desc nulls last, p.updated_at desc
       limit $2`,
      [viewerId, safeLimit],
    );
    if (result.rows.length === 0) return [];
    const agentInfo = await loadAgentInfo(
      db,
      result.rows.map((row) => row.id),
    );
    return result.rows.map((row) => {
      const agents = agentInfo.get(row.id) ?? { count: 0, mascots: [] };
      return {
        id: row.id,
        owner_id: row.owner_id,
        title: row.title,
        description: row.description,
        published: row.published,
        published_at: row.published_at ? toIso(row.published_at) : null,
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
        agentCount: agents.count,
        mascots: agents.mascots,
        owner: {
          id: row.owner_profile_id,
          username: row.owner_username,
          name: row.owner_name,
          avatar_url: row.owner_avatar_url,
        },
      };
    });
  });
}
