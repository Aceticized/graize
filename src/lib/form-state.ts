import type { AgentScripts, MascotId } from "@/lib/projects/blocks";
import type {
  AgentTriggerStatus,
  ProjectRunResult,
} from "@/lib/projects/run-types";
import type {
  Alarm,
  CalendarItem,
  CountdownTimer,
  DirectMessage,
  Note,
  ProjectChatMessage,
  ProjectComment,
  Stopwatch,
} from "@/lib/types";

export type AuthFormState = {
  errors?: {
    name?: string[];
    username?: string[];
    password?: string[];
  };
  message?: string;
};

export type ProfileFormState = {
  errors?: {
    name?: string[];
    bio?: string[];
  };
  message?: string;
  success?: boolean;
};

export type ClassroomFormState = {
  errors?: {
    name?: string[];
    code?: string[];
  };
  message?: string;
};

export type ActionResult = {
  error?: string;
};

export type MessageSendResult = {
  message?: DirectMessage;
  error?: string;
};

export type MessagesPollResult = {
  messages?: DirectMessage[];
  error?: string;
};

export type CalendarItemResult = {
  item?: CalendarItem;
  error?: string;
};

export type AlarmResult = {
  alarm?: Alarm;
  error?: string;
};

export type StopwatchActionResult = {
  stopwatch?: Stopwatch;
  elapsedMs?: number;
  error?: string;
};

export type CountdownTimerResult = {
  timer?: CountdownTimer;
  error?: string;
};

export type NoteResult = {
  note?: Note;
  error?: string;
};

export type ProjectFormState = {
  errors?: {
    title?: string[];
    description?: string[];
  };
  message?: string;
};

export type ProjectDraftAgent = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
};

export type ProjectDraft = {
  title: string;
  description: string;
  agents: ProjectDraftAgent[];
};

export type SaveProjectResult =
  | {
      ok: true;
      saved: ProjectDraft;
      updatedAt: string;
      triggerSpecs?: AgentTriggerStatus[];
    }
  | { ok: false; error: string };

export type PublishProjectResult = {
  ok: boolean;
  published?: boolean;
  publishedAt?: string | null;
  error?: string;
};

export type AiKeyStatus = {
  configured: boolean;
  source: "account" | "server" | null;
  keyHint: string | null;
  modelLabel: string;
};

export type SaveAiKeyResult = {
  ok: boolean;
  status?: AiKeyStatus;
  error?: string;
};

export type CurioKeyStatus = {
  configured: boolean;
  source: "account" | "server" | null;
  keyHint: string | null;
  providerLabel: string;
};

export type SaveCurioKeyResult = {
  ok: boolean;
  status?: CurioKeyStatus;
  error?: string;
};

export type RefreshTriggersResult = {
  ok: boolean;
  triggerSpecs?: AgentTriggerStatus[];
  error?: string;
};

export type ProjectChatSendResult = {
  message?: ProjectChatMessage;
  error?: string;
};

export type ProjectChatPollResult = {
  messages?: ProjectChatMessage[];
  error?: string;
};

export type RunProjectActionResult = ProjectRunResult;

export type ProjectLikeResult = {
  ok: boolean;
  liked?: boolean;
  likeCount?: number;
  error?: string;
};

export type ProjectStarResult = {
  ok: boolean;
  starred?: boolean;
  error?: string;
};

export type ProjectCommentResult = {
  ok: boolean;
  comment?: ProjectComment;
  commentCount?: number;
  error?: string;
};
