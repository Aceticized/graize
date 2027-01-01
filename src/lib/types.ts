import type { AgentScripts, MascotId } from "@/lib/projects/blocks";
import type { TriggerSpecMap, TriggerStateMap } from "@/lib/projects/triggers";

export type Profile = {
  id: string;
  username: string;
  name: string;
  bio: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

export type Classroom = {
  id: string;
  name: string;
  code: string;
  owner_id: string;
  created_at: string;
};

export type ClassroomRole = "owner" | "member";

export type ClassroomSummary = Classroom & {
  role: ClassroomRole;
  memberCount: number;
};

export type ClassroomMemberProfile = Pick<
  Profile,
  "id" | "username" | "name" | "avatar_url"
>;

export type ClassroomMember = {
  userId: string;
  role: ClassroomRole;
  joinedAt: string;
  profile: ClassroomMemberProfile;
};

export type ClassroomDetail = {
  classroom: Classroom;
  role: ClassroomRole;
  members: ClassroomMember[];
};

// ============================================================
// Private direct messages
// ============================================================

export type DirectConversation = {
  id: string;
  user_a: string;
  user_b: string;
  created_at: string;
  last_message_at: string | null;
};

export type DirectMessage = {
  id: number;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

export type ConversationSummary = {
  conversationId: string;
  otherUser: ClassroomMemberProfile;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastMessageSenderId: string | null;
};

export type ConversationDetail = {
  conversation: DirectConversation;
  otherUser: Profile;
  messages: DirectMessage[];
};

export type Classmate = ClassroomMemberProfile & {
  sharedClassrooms: number;
};

// ============================================================
// Calendar, alarms, notes
// ============================================================

export type CalendarKind = "event" | "task";
export type CalendarColor = "lime" | "clay" | "sky" | "violet" | "amber";

export type CalendarItem = {
  id: string;
  user_id: string;
  kind: CalendarKind;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  completed: boolean;
  color: CalendarColor;
  created_at: string;
  updated_at: string;
};

export type CalendarItemInput = {
  kind: CalendarKind;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  color: CalendarColor;
};

export type Alarm = {
  id: string;
  user_id: string;
  label: string;
  hour: number;
  minute: number;
  enabled: boolean;
  created_at: string;
};

export type AlarmInput = {
  label: string;
  hour: number;
  minute: number;
};

export type Note = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
};

// ============================================================
// Agent projects
// ============================================================

export type Project = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectSummary = Project & {
  agentCount: number;
  mascots: MascotId[];
};

export type ProjectAgent = {
  id: string;
  project_id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
  trigger_specs: TriggerSpecMap;
  trigger_state: TriggerStateMap;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ProjectDetail = {
  project: Project;
  owner: ClassroomMemberProfile;
  agents: ProjectAgent[];
  isOwner: boolean;
};

export type ProjectComment = {
  id: string;
  project_id: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
  content: string;
  created_at: string;
};

export type ProjectSocialState = {
  likeCount: number;
  commentCount: number;
  viewerLiked: boolean;
  viewerStarred: boolean;
  comments: ProjectComment[];
};

export type StarredProjectSummary = ProjectSummary & {
  owner: ClassroomMemberProfile;
  starred_at: string;
};

export type CommunityProjectSummary = ProjectSummary & {
  owner: ClassroomMemberProfile;
};

export type ProjectChatMessage = {
  id: number;
  project_id: string;
  sender_kind: "owner" | "agent";
  agent_id: string | null;
  sender_name: string;
  content: string;
  created_at: string;
};

export type ProjectChatSummary = {
  projectId: string;
  title: string;
  agentCount: number;
  mascots: MascotId[];
  lastMessage: string | null;
  lastMessageSenderName: string | null;
  lastMessageAt: string | null;
};

export type ClockAlertKind = "alarm_ring" | "timer_finished";

export type ClockAlert = {
  id: string;
  kind: ClockAlertKind;
  title: string;
  body: string;
  data: Record<string, unknown>;
  created_at: string;
};

export type CountdownTimer = {
  id: string;
  user_id: string;
  label: string;
  duration_seconds: number;
  started_at: string;
  ends_at: string;
  agent_id: string | null;
  created_at: string;
};

export type Stopwatch = {
  id: string;
  user_id: string;
  label: string;
  running: boolean;
  started_at: string | null;
  accumulated_ms: number;
  agent_id: string | null;
  created_at: string;
  updated_at: string;
};
