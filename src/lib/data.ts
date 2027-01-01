import "server-only";

import { isLocalBackend } from "@/lib/backend";
import { localGetCalendarItems } from "@/lib/local/calendar";
import {
  localGetClassroomDetail,
  localGetClassroomSummaries,
  localGetProfileByUsername,
} from "@/lib/local/data";
import {
  localGetConversationDetail,
  localListClassmates,
  localListConversations,
} from "@/lib/local/dms";
import { localGetNote, localGetNotes } from "@/lib/local/notes";
import {
  localGetProjectDetail,
  localListProjectSummaries,
} from "@/lib/local/projects";
import {
  localGetProjectSocial,
  localListCommunityProjects,
  localListStarredProjects,
} from "@/lib/local/project-social";
import {
  localListStopwatches,
  localListTimers,
} from "@/lib/local/clock-extra";
import {
  localListProjectChatMessages,
  localListProjectChatSummaries,
} from "@/lib/local/project-chat";
import {
  localListProjectRuns,
  localListTriggeredRunsSince,
} from "@/lib/local/projects";
import { localGetAlarms } from "@/lib/local/time";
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
import type { DbClient } from "@/lib/supabase/server";
import type {
  Alarm,
  CalendarItem,
  Classmate,
  CountdownTimer,
  Classroom,
  ClassroomDetail,
  ClassroomMember,
  ClassroomMemberProfile,
  ClassroomRole,
  ClassroomSummary,
  ConversationDetail,
  ConversationSummary,
  DirectConversation,
  DirectMessage,
  CommunityProjectSummary,
  Note,
  Profile,
  Project,
  ProjectAgent,
  ProjectChatMessage,
  ProjectChatSummary,
  ProjectComment,
  ProjectDetail,
  ProjectSocialState,
  ProjectSummary,
  StarredProjectSummary,
  Stopwatch,
} from "@/lib/types";

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

// ============================================================
// Profiles and classrooms
// ============================================================

export async function getClassroomSummaries(
  supabase: DbClient | null,
  userId: string,
): Promise<ClassroomSummary[]> {
  if (isLocalBackend()) {
    return localGetClassroomSummaries(userId);
  }
  if (!supabase) return [];

  type MembershipRow = {
    role: ClassroomRole;
    classroom: Classroom | Classroom[] | null;
  };

  const { data, error } = await supabase
    .from("classroom_members")
    .select(
      "role, joined_at, classroom:classrooms!classroom_members_classroom_id_fkey(id, name, code, owner_id, created_at)",
    )
    .eq("user_id", userId)
    .order("joined_at", { ascending: false });

  if (error) {
    console.error("Failed to load classroom memberships:", error);
    return [];
  }

  const rows = (data ?? []) as unknown as MembershipRow[];
  const items: Array<Classroom & { role: ClassroomRole }> = [];

  for (const row of rows) {
    const classroom = firstRelation(row.classroom);
    if (classroom) items.push({ ...classroom, role: row.role });
  }

  if (items.length === 0) return [];

  const counts = new Map<string, number>();
  const { data: memberRows } = await supabase
    .from("classroom_members")
    .select("classroom_id")
    .in(
      "classroom_id",
      items.map((item) => item.id),
    );

  if (Array.isArray(memberRows)) {
    for (const row of memberRows as Array<{ classroom_id: string }>) {
      counts.set(row.classroom_id, (counts.get(row.classroom_id) ?? 0) + 1);
    }
  }

  return items.map((item) => ({
    ...item,
    memberCount: counts.get(item.id) ?? 1,
  }));
}

export async function getClassroomMembers(
  supabase: DbClient,
  classroomId: string,
): Promise<ClassroomMember[]> {
  type MemberRow = {
    user_id: string;
    role: ClassroomRole;
    joined_at: string;
    profile: ClassroomMemberProfile | ClassroomMemberProfile[] | null;
  };

  const { data, error } = await supabase
    .from("classroom_members")
    .select(
      "user_id, role, joined_at, profile:profiles!classroom_members_user_id_fkey(id, username, name, avatar_url)",
    )
    .eq("classroom_id", classroomId)
    .order("joined_at", { ascending: true });

  if (error) {
    console.error("Failed to load classroom members:", error);
    return [];
  }

  const rows = (data ?? []) as unknown as MemberRow[];
  const members: ClassroomMember[] = [];

  for (const row of rows) {
    const profile = firstRelation(row.profile);
    if (!profile) continue;
    members.push({
      userId: row.user_id,
      role: row.role,
      joinedAt: row.joined_at,
      profile,
    });
  }

  return members.sort((a, b) => {
    if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
    return a.profile.name.localeCompare(b.profile.name);
  });
}

export async function getClassroomDetail(
  supabase: DbClient | null,
  classroomId: string,
  userId: string,
): Promise<ClassroomDetail | null> {
  if (isLocalBackend()) {
    return localGetClassroomDetail(userId, classroomId);
  }
  if (!supabase) return null;

  const { data: classroomData } = await supabase
    .from("classrooms")
    .select("*")
    .eq("id", classroomId)
    .maybeSingle();

  const classroom = (classroomData as Classroom | null) ?? null;
  if (!classroom) return null;

  const { data: membershipData } = await supabase
    .from("classroom_members")
    .select("role")
    .eq("classroom_id", classroomId)
    .eq("user_id", userId)
    .maybeSingle();

  const membership = membershipData as { role: ClassroomRole } | null;
  if (!membership) return null;

  const members = await getClassroomMembers(supabase, classroomId);

  return {
    classroom,
    role: membership.role,
    members,
  };
}

export async function getProfileByUsername(
  supabase: DbClient | null,
  username: string,
): Promise<Profile | null> {
  if (isLocalBackend()) {
    return localGetProfileByUsername(username);
  }
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", username.trim().toLowerCase())
    .maybeSingle();

  if (error) {
    console.error("Failed to load profile:", error);
    return null;
  }

  return (data as Profile | null) ?? null;
}

// ============================================================
// Private messages
// ============================================================

export async function getConversationSummaries(
  supabase: DbClient | null,
  userId: string,
): Promise<ConversationSummary[]> {
  if (isLocalBackend()) {
    return localListConversations(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase.rpc("list_direct_conversations");
  if (error) {
    console.error("Failed to load conversations:", error);
    return [];
  }

  type Row = {
    conversation_id: string;
    other_user_id: string;
    other_username: string;
    other_name: string;
    other_avatar_url: string | null;
    last_message: string | null;
    last_message_at: string | null;
    last_message_sender_id: string | null;
  };

  return ((data ?? []) as Row[]).map((row) => ({
    conversationId: row.conversation_id,
    otherUser: {
      id: row.other_user_id,
      username: row.other_username,
      name: row.other_name,
      avatar_url: row.other_avatar_url,
    },
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
    lastMessageSenderId: row.last_message_sender_id,
  }));
}

export async function getClassmates(
  supabase: DbClient | null,
  userId: string,
): Promise<Classmate[]> {
  if (isLocalBackend()) {
    return localListClassmates(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase.rpc("list_classmates");
  if (error) {
    console.error("Failed to load classmates:", error);
    return [];
  }

  type Row = {
    id: string;
    username: string;
    name: string;
    avatar_url: string | null;
    shared_classrooms: number;
  };

  return ((data ?? []) as Row[]).map((row) => ({
    id: row.id,
    username: row.username,
    name: row.name,
    avatar_url: row.avatar_url,
    sharedClassrooms: Number(row.shared_classrooms),
  }));
}

export async function getConversationDetail(
  supabase: DbClient | null,
  conversationId: string,
  userId: string,
): Promise<ConversationDetail | null> {
  if (isLocalBackend()) {
    return localGetConversationDetail(userId, conversationId);
  }
  if (!supabase) return null;

  const { data: conversationData, error: conversationError } = await supabase
    .from("direct_conversations")
    .select("id, user_a, user_b, created_at, last_message_at")
    .eq("id", conversationId)
    .maybeSingle();

  if (conversationError) {
    console.error("Failed to load conversation:", conversationError);
  }
  const conversation = (conversationData as DirectConversation | null) ?? null;
  if (!conversation) return null;

  const otherUserId =
    conversation.user_a === userId ? conversation.user_b : conversation.user_a;

  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", otherUserId)
    .maybeSingle();

  if (profileError) {
    console.error("Failed to load conversation profile:", profileError);
  }
  const otherUser = (profileData as Profile | null) ?? null;
  if (!otherUser) return null;

  const { data: messageData, error: messageError } = await supabase
    .from("direct_messages")
    .select("id, conversation_id, sender_id, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);

  if (messageError) {
    console.error("Failed to load direct messages:", messageError);
  }

  const messages = ((messageData ?? []) as DirectMessage[]).slice().reverse();

  return { conversation, otherUser, messages };
}

// ============================================================
// Calendar, alarms, notes
// ============================================================

export async function getCalendarItems(
  supabase: DbClient | null,
  userId: string,
): Promise<CalendarItem[]> {
  if (isLocalBackend()) {
    return localGetCalendarItems(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("calendar_items")
    .select("*")
    .eq("user_id", userId)
    .order("starts_at", { ascending: true });

  if (error) {
    console.error("Failed to load calendar items:", error);
    return [];
  }

  return (data ?? []) as CalendarItem[];
}

export async function getAlarms(
  supabase: DbClient | null,
  userId: string,
): Promise<Alarm[]> {
  if (isLocalBackend()) {
    return localGetAlarms(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("alarms")
    .select("*")
    .eq("user_id", userId)
    .order("hour", { ascending: true })
    .order("minute", { ascending: true });

  if (error) {
    console.error("Failed to load alarms:", error);
    return [];
  }

  return (data ?? []) as Alarm[];
}

export async function getNotes(
  supabase: DbClient | null,
  userId: string,
): Promise<Note[]> {
  if (isLocalBackend()) {
    return localGetNotes(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("notes")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Failed to load notes:", error);
    return [];
  }

  return (data ?? []) as Note[];
}

export async function getNote(
  supabase: DbClient | null,
  noteId: string,
  userId: string,
): Promise<Note | null> {
  if (isLocalBackend()) {
    return localGetNote(userId, noteId);
  }
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("notes")
    .select("*")
    .eq("id", noteId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Failed to load note:", error);
    return null;
  }

  return (data as Note | null) ?? null;
}

// ============================================================
// Agent projects
// ============================================================

type SupabaseProjectRow = Project;

type SupabaseAgentLite = {
  project_id: string;
  mascot: string;
};

async function attachProjectAgentCounts(
  supabase: DbClient,
  projects: SupabaseProjectRow[],
): Promise<ProjectSummary[]> {
  if (projects.length === 0) return [];

  const { data, error } = await supabase
    .from("project_agents")
    .select("project_id, mascot")
    .in(
      "project_id",
      projects.map((project) => project.id),
    )
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("Failed to load project agents:", error);
  }

  const grouped = new Map<string, { count: number; mascots: MascotId[] }>();
  for (const row of (data ?? []) as SupabaseAgentLite[]) {
    if (!isMascotId(row.mascot)) continue;
    const entry = grouped.get(row.project_id) ?? { count: 0, mascots: [] };
    entry.count += 1;
    if (!entry.mascots.includes(row.mascot) && entry.mascots.length < 4) {
      entry.mascots.push(row.mascot);
    }
    grouped.set(row.project_id, entry);
  }

  return projects.map((project) => {
    const entry = grouped.get(project.id) ?? { count: 0, mascots: [] };
    return { ...project, agentCount: entry.count, mascots: entry.mascots };
  });
}

export async function getOwnProjectSummaries(
  supabase: DbClient | null,
  userId: string,
): Promise<ProjectSummary[]> {
  if (isLocalBackend()) {
    return localListProjectSummaries(userId, userId, false);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Failed to load projects:", error);
    return [];
  }

  return attachProjectAgentCounts(supabase, (data ?? []) as SupabaseProjectRow[]);
}

export async function getPublishedProjectSummaries(
  supabase: DbClient | null,
  ownerId: string,
  viewerId: string,
): Promise<ProjectSummary[]> {
  if (isLocalBackend()) {
    return localListProjectSummaries(viewerId, ownerId, true);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("published", true)
    .order("published_at", { ascending: false });

  if (error) {
    console.error("Failed to load published projects:", error);
    return [];
  }

  return attachProjectAgentCounts(supabase, (data ?? []) as SupabaseProjectRow[]);
}

export async function getProjectDetail(
  supabase: DbClient | null,
  projectId: string,
  viewerId: string,
): Promise<ProjectDetail | null> {
  if (isLocalBackend()) {
    return localGetProjectDetail(viewerId, projectId);
  }
  if (!supabase) return null;

  type ProjectWithOwnerRow = Project & {
    owner: ClassroomMemberProfile | ClassroomMemberProfile[] | null;
  };

  const { data: projectData, error: projectError } = await supabase
    .from("projects")
    .select(
      "*, owner:profiles!projects_owner_id_fkey(id, username, name, avatar_url)",
    )
    .eq("id", projectId)
    .maybeSingle();

  if (projectError) {
    console.error("Failed to load project:", projectError);
    return null;
  }

  const row = projectData as ProjectWithOwnerRow | null;
  if (!row) return null;

  const owner = firstRelation(row.owner);
  if (!owner) return null;

  const { data: agentData, error: agentError } = await supabase
    .from("project_agents")
    .select("*")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (agentError) {
    console.error("Failed to load project agents:", agentError);
  }

  const { owner: _ownerRelation, ...projectRow } = row;
  void _ownerRelation;

  const agents: ProjectAgent[] = (
    (agentData ?? []) as Array<
      Omit<ProjectAgent, "mascot" | "scripts" | "trigger_specs" | "trigger_state"> & {
        mascot: string;
        scripts: unknown;
        trigger_specs?: unknown;
        trigger_state?: unknown;
      }
    >
  ).map((agent) => ({
    id: agent.id,
    project_id: agent.project_id,
    name: agent.name,
    mascot: isMascotId(agent.mascot) ? agent.mascot : "pip",
    scripts: Array.isArray(agent.scripts) ? (agent.scripts as AgentScripts) : [],
    trigger_specs: parseTriggerMap(agent.trigger_specs),
    trigger_state: parseTriggerStateMap(agent.trigger_state),
    sort_order: Number(agent.sort_order),
    created_at: agent.created_at,
    updated_at: agent.updated_at,
  }));

  return {
    project: projectRow as Project,
    owner,
    agents,
    isOwner: row.owner_id === viewerId,
  };
}

// ============================================================
// Project social: likes, comments, private stars, community
// ============================================================

type SupabaseSocialCommentRow = {
  id: string;
  project_id: string;
  content: string;
  created_at: string;
  author:
    | {
        id: string;
        username: string;
        name: string;
        avatar_url: string | null;
      }
    | Array<{
        id: string;
        username: string;
        name: string;
        avatar_url: string | null;
      }>
    | null;
};

export async function getProjectSocial(
  supabase: DbClient | null,
  projectId: string,
  viewerId: string,
): Promise<ProjectSocialState> {
  if (isLocalBackend()) {
    return localGetProjectSocial(viewerId, projectId);
  }
  const empty: ProjectSocialState = {
    likeCount: 0,
    commentCount: 0,
    viewerLiked: false,
    viewerStarred: false,
    comments: [],
  };
  if (!supabase) return empty;

  const [likesCountResult, viewerLikeResult, viewerStarResult, commentsResult] =
    await Promise.all([
      supabase
        .from("project_likes")
        .select("*", { count: "exact", head: true })
        .eq("project_id", projectId),
      supabase
        .from("project_likes")
        .select("project_id")
        .eq("project_id", projectId)
        .eq("user_id", viewerId)
        .maybeSingle(),
      supabase
        .from("project_stars")
        .select("project_id")
        .eq("project_id", projectId)
        .eq("user_id", viewerId)
        .maybeSingle(),
      supabase
        .from("project_comments")
        .select(
          "id, project_id, content, created_at, author:profiles!project_comments_author_id_fkey(id, username, name, avatar_url)",
        )
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
    ]);

  if (likesCountResult.error) {
    console.error("Failed to count project likes:", likesCountResult.error);
  }
  if (commentsResult.error) {
    console.error("Failed to load project comments:", commentsResult.error);
  }

  const comments: ProjectComment[] = [];
  for (const row of (commentsResult.data ?? []) as unknown as SupabaseSocialCommentRow[]) {
    const author = firstRelation(row.author);
    if (!author) continue;
    comments.push({
      id: row.id,
      project_id: row.project_id,
      author_id: author.id,
      author_username: author.username,
      author_name: author.name,
      author_avatar_url: author.avatar_url,
      content: row.content,
      created_at: row.created_at,
    });
  }

  return {
    likeCount: likesCountResult.count ?? 0,
    commentCount: comments.length,
    viewerLiked: Boolean(viewerLikeResult.data),
    viewerStarred: Boolean(viewerStarResult.data),
    comments,
  };
}

type SupabaseCommunityProjectRow = Project & {
  owner: ClassroomMemberProfile | ClassroomMemberProfile[] | null;
};

export async function getStarredProjectsForUser(
  supabase: DbClient | null,
  userId: string,
): Promise<StarredProjectSummary[]> {
  if (isLocalBackend()) {
    return localListStarredProjects(userId);
  }
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("project_stars")
    .select(
      "created_at, project:projects!project_stars_project_id_fkey(*, owner:profiles!projects_owner_id_fkey(id, username, name, avatar_url))",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Failed to load starred projects:", error);
    return [];
  }

  type StarRow = {
    created_at: string;
    project: SupabaseCommunityProjectRow | SupabaseCommunityProjectRow[] | null;
  };
  const rows = (data ?? []) as unknown as StarRow[];
  const projects: Array<{ project: SupabaseCommunityProjectRow; owner: ClassroomMemberProfile; starredAt: string }> = [];
  for (const row of rows) {
    const project = firstRelation(row.project);
    if (!project || !project.published) continue;
    const owner = firstRelation(project.owner);
    if (!owner) continue;
    projects.push({ project, owner, starredAt: row.created_at });
  }
  const summaries = await attachProjectAgentCounts(
    supabase,
    projects.map((item) => item.project),
  );
  return summaries.map((summary, index) => ({
    ...summary,
    owner: projects[index].owner,
    starred_at: projects[index].starredAt,
  }));
}

export async function getCommunityProjects(
  supabase: DbClient | null,
  viewerId: string,
  limit = 12,
): Promise<CommunityProjectSummary[]> {
  if (isLocalBackend()) {
    return localListCommunityProjects(viewerId, limit);
  }
  if (!supabase) return [];

  const safeLimit = Math.max(1, Math.min(24, Math.trunc(limit)));
  const { data, error } = await supabase
    .from("projects")
    .select(
      "*, owner:profiles!projects_owner_id_fkey(id, username, name, avatar_url)",
    )
    .eq("published", true)
    .neq("owner_id", viewerId)
    .order("published_at", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error("Failed to load community projects:", error);
    return [];
  }

  const rows = (data ?? []) as unknown as SupabaseCommunityProjectRow[];
  const valid: Array<{ project: SupabaseCommunityProjectRow; owner: ClassroomMemberProfile }> = [];
  for (const row of rows) {
    const owner = firstRelation(row.owner);
    if (!owner) continue;
    valid.push({ project: row, owner });
  }
  const summaries = await attachProjectAgentCounts(
    supabase,
    valid.map((item) => item.project),
  );
  return summaries.map((summary, index) => ({
    ...summary,
    owner: valid[index].owner,
  }));
}

// ============================================================
// Project group chat, run history, timers, stopwatches
// ============================================================

export async function getProjectChatMessages(
  supabase: DbClient | null,
  projectId: string,
  userId: string,
  limit = 200,
): Promise<ProjectChatMessage[]> {
  if (isLocalBackend()) {
    return localListProjectChatMessages(userId, projectId, limit);
  }
  if (!supabase) return [];

  const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
  const { data, error } = await supabase
    .from("project_chat_messages")
    .select(
      "id, project_id, sender_kind, agent_id, sender_name, content, created_at",
    )
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error("Failed to load project chat:", error);
    return [];
  }

  return ((data ?? []) as Array<Omit<ProjectChatMessage, "id"> & { id: number | string }>)
    .map((row) => ({ ...row, id: Number(row.id) }))
    .reverse();
}

export async function getProjectChatSummaries(
  supabase: DbClient | null,
  userId: string,
): Promise<ProjectChatSummary[]> {
  if (isLocalBackend()) {
    return localListProjectChatSummaries(userId);
  }
  if (!supabase) return [];

  const { data: projectData, error: projectError } = await supabase
    .from("projects")
    .select("id, title, updated_at")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false });

  if (projectError) {
    console.error("Failed to load projects for chat:", projectError);
    return [];
  }

  const projects = (projectData ?? []) as Array<{
    id: string;
    title: string;
    updated_at: string;
  }>;
  if (projects.length === 0) return [];
  const projectIds = projects.map((project) => project.id);

  const [{ data: agentData }, { data: messageData }] = await Promise.all([
    supabase
      .from("project_agents")
      .select("project_id, mascot")
      .in("project_id", projectIds)
      .order("sort_order", { ascending: true }),
    supabase
      .from("project_chat_messages")
      .select("project_id, content, sender_name, created_at")
      .in("project_id", projectIds)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1000),
  ]);

  const agentInfo = new Map<string, { count: number; mascots: MascotId[] }>();
  for (const row of (agentData ?? []) as Array<{ project_id: string; mascot: string }>) {
    if (!isMascotId(row.mascot)) continue;
    const entry = agentInfo.get(row.project_id) ?? { count: 0, mascots: [] };
    entry.count += 1;
    if (!entry.mascots.includes(row.mascot) && entry.mascots.length < 4) {
      entry.mascots.push(row.mascot);
    }
    agentInfo.set(row.project_id, entry);
  }

  const lastByProject = new Map<
    string,
    { content: string; sender_name: string; created_at: string }
  >();
  for (const row of (messageData ?? []) as Array<{
    project_id: string;
    content: string;
    sender_name: string;
    created_at: string;
  }>) {
    if (!lastByProject.has(row.project_id)) lastByProject.set(row.project_id, row);
  }

  return projects
    .map((project) => {
      const agents = agentInfo.get(project.id) ?? { count: 0, mascots: [] };
      const last = lastByProject.get(project.id);
      return {
        projectId: project.id,
        title: project.title,
        agentCount: agents.count,
        mascots: agents.mascots,
        lastMessage: last?.content ?? null,
        lastMessageSenderName: last?.sender_name ?? null,
        lastMessageAt: last?.created_at ?? null,
        sortTime: Date.parse(last?.created_at ?? project.updated_at) || 0,
      };
    })
    .sort((a, b) => b.sortTime - a.sortTime)
    .map((item) => ({
      projectId: item.projectId,
      title: item.title,
      agentCount: item.agentCount,
      mascots: item.mascots,
      lastMessage: item.lastMessage,
      lastMessageSenderName: item.lastMessageSenderName,
      lastMessageAt: item.lastMessageAt,
    }));
}

export async function getCountdownTimers(
  supabase: DbClient | null,
  userId: string,
): Promise<CountdownTimer[]> {
  if (isLocalBackend()) return localListTimers(userId);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("countdown_timers")
    .select("*")
    .eq("user_id", userId)
    .order("ends_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Failed to load timers:", error);
    return [];
  }
  return (data ?? []) as CountdownTimer[];
}

export async function getStopwatches(
  supabase: DbClient | null,
  userId: string,
): Promise<Stopwatch[]> {
  if (isLocalBackend()) return localListStopwatches(userId);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("stopwatches")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) {
    console.error("Failed to load stopwatches:", error);
    return [];
  }
  return ((data ?? []) as Array<Omit<Stopwatch, "accumulated_ms"> & { accumulated_ms: number | string }>).map(
    (row) => ({ ...row, accumulated_ms: Number(row.accumulated_ms) }),
  );
}

export async function getRecentProjectRuns(
  supabase: DbClient | null,
  projectId: string,
  userId: string,
  limit = 8,
): Promise<ProjectRunRecord[]> {
  if (isLocalBackend()) return localListProjectRuns(userId, projectId, limit);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("project_runs")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(Math.max(1, Math.min(50, limit)));

  if (error) {
    console.error("Failed to load project runs:", error);
    return [];
  }

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    project_id: String(row.project_id),
    agent_id: typeof row.agent_id === "string" ? row.agent_id : null,
    agent_name: String(row.agent_name ?? "Agent"),
    trigger_script_id:
      typeof row.trigger_script_id === "string" ? row.trigger_script_id : null,
    trigger_text: String(row.trigger_text ?? ""),
    trigger_kind: String(row.trigger_kind ?? "manual") as TriggerKind,
    goal: String(row.goal ?? ""),
    goal_reached: Boolean(row.goal_reached),
    summary: String(row.summary ?? ""),
    mode: row.mode === "trigger" ? "trigger" : "manual",
    events: Array.isArray(row.events) ? (row.events as RunEvent[]) : [],
    tool_calls: Number(row.tool_calls ?? 0),
    created_at: String(row.created_at ?? ""),
  }));
}

/**
 * Triggered runs created after `sinceIso`, used by the browser heartbeat to
 * show toasts for runs that the server-side scheduler already completed.
 */
export async function getTriggeredRunsSince(
  supabase: DbClient | null,
  userId: string,
  sinceIso: string,
  limit = 10,
): Promise<TriggeredRunInfo[]> {
  if (isLocalBackend()) {
    return localListTriggeredRunsSince(userId, sinceIso, limit);
  }
  if (!supabase) return [];

  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  const { data, error } = await supabase
    .from("project_runs")
    .select("*")
    .eq("mode", "trigger")
    .gt("created_at", sinceIso)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(safeLimit);

  if (error) {
    console.error("Failed to load recent triggered runs:", error);
    return [];
  }
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  if (rows.length === 0) return [];

  const projectIds = [
    ...new Set(rows.map((row) => String(row.project_id ?? "")).filter(Boolean)),
  ];
  const agentIds = [
    ...new Set(
      rows
        .map((row) => (typeof row.agent_id === "string" ? row.agent_id : ""))
        .filter(Boolean),
    ),
  ];

  const [projectsResult, agentsResult] = await Promise.all([
    projectIds.length > 0
      ? supabase.from("projects").select("id, title").in("id", projectIds)
      : Promise.resolve({ data: [], error: null }),
    agentIds.length > 0
      ? supabase.from("project_agents").select("id, mascot").in("id", agentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const projectTitles = new Map<string, string>();
  for (const row of (projectsResult.data ?? []) as Array<{ id: string; title: string }>) {
    projectTitles.set(row.id, row.title);
  }
  const agentMascots = new Map<string, string>();
  for (const row of (agentsResult.data ?? []) as Array<{ id: string; mascot: string }>) {
    agentMascots.set(row.id, row.mascot);
  }

  return rows.map((row) => {
    const rawMascot =
      typeof row.agent_id === "string" ? agentMascots.get(row.agent_id) : undefined;
    return {
      runId: String(row.id),
      projectId: String(row.project_id ?? ""),
      projectTitle: projectTitles.get(String(row.project_id ?? "")) ?? "Project",
      agentId: typeof row.agent_id === "string" ? row.agent_id : null,
      agentName: String(row.agent_name ?? "Agent"),
      agentMascot:
        rawMascot && isMascotId(rawMascot) ? rawMascot : "pip",
      triggerText: String(row.trigger_text ?? ""),
      triggerKind: String(row.trigger_kind ?? "manual") as TriggerKind,
      goalReached: Boolean(row.goal_reached),
      summary: String(row.summary ?? ""),
      events: Array.isArray(row.events) ? (row.events as RunEvent[]) : [],
      toolCalls: Number(row.tool_calls ?? 0),
    };
  });
}
