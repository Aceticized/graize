"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getActionUser, getAuthContext, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";
import type {
  MessageSendResult,
  MessagesPollResult,
  ProjectChatPollResult,
  ProjectChatSendResult,
} from "@/lib/form-state";
import {
  localFetchNewDirectMessages,
  localGetOrCreateConversation,
  localSendDirectMessage,
} from "@/lib/local/dms";
import {
  localFetchNewProjectChatMessages,
  localSendProjectChatMessage,
} from "@/lib/local/project-chat";
import type { ProjectChatMessage } from "@/lib/types";
import type { DirectMessage } from "@/lib/types";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Starts or reopens a private conversation with a classmate and redirects to
 * the thread. Intended for use as a `<form action={startConversation}>`.
 */
export async function startConversation(formData: FormData): Promise<void> {
  const otherUserId = String(formData.get("otherUserId") ?? "").trim();

  if (!UUID_REGEX.test(otherUserId)) {
    redirect("/messages?error=invalid");
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const result = await localGetOrCreateConversation(userId, otherUserId);

    if (!result.ok) {
      redirect(
        `/messages?error=${result.reason === "not_allowed" ? "classmates" : "failed"}`,
      );
    }

    revalidatePath("/messages");
    redirect(`/messages/${result.id}`);
  }

  if (!hasSupabaseEnv()) {
    redirect("/messages?error=config");
  }

  const { supabase } = await getActionUser();
  const { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
    p_other_user_id: otherUserId,
  });

  if (error || typeof data !== "string") {
    console.error("Failed to start conversation:", error);
    const lower = (error?.message ?? "").toLowerCase();
    const isClassmateRule =
      lower.includes("share a classroom") || lower.includes("choose someone else");
    redirect(`/messages?error=${isClassmateRule ? "classmates" : "failed"}`);
  }

  revalidatePath("/messages");
  redirect(`/messages/${data}`);
}

export async function sendDirectMessage(
  conversationId: string,
  content: string,
): Promise<MessageSendResult> {
  if (typeof conversationId !== "string" || !UUID_REGEX.test(conversationId)) {
    return { error: "That conversation link isn't valid." };
  }

  const trimmed = typeof content === "string" ? content.trim() : "";

  if (!trimmed) {
    return { error: "Write a message first." };
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return { error: `Messages can be up to ${MAX_MESSAGE_LENGTH} characters.` };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();

    try {
      const message = await localSendDirectMessage(userId, conversationId, trimmed);
      return { message };
    } catch (error) {
      console.error("[graize-local] Failed to send direct message:", error);
      return {
        error: "Your message didn't send. Make sure this conversation is still yours.",
      };
    }
  }

  if (!hasSupabaseEnv()) {
    return { error: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("direct_messages")
    .insert({
      conversation_id: conversationId,
      sender_id: userId,
      content: trimmed,
    })
    .select("id, conversation_id, sender_id, content, created_at")
    .single();

  if (error || !data) {
    console.error("Failed to send direct message:", error);
    return {
      error: "Your message didn't send. Check your connection and try again.",
    };
  }

  return { message: data as DirectMessage };
}

// ============================================================
// Project group chats (owner + project agents)
// ============================================================

const MAX_PROJECT_CHAT_LENGTH = 4000;

export async function sendProjectChatMessage(
  projectId: string,
  rawContent: string,
): Promise<ProjectChatSendResult> {
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { error: "That project chat link isn't valid." };
  }
  const content = typeof rawContent === "string" ? rawContent.trim() : "";
  if (!content) return { error: "Write a message first." };
  if (content.length > MAX_PROJECT_CHAT_LENGTH) {
    return { error: `Messages can be up to ${MAX_PROJECT_CHAT_LENGTH} characters.` };
  }

  const context = await getAuthContext();
  if (!context.userId || !context.profile) {
    return { error: "You need to be signed in to send a message." };
  }

  if (isLocalBackend()) {
    try {
      const message = await localSendProjectChatMessage(context.userId, {
        projectId,
        senderKind: "owner",
        agentId: null,
        senderName: context.profile.name,
        content,
      });
      revalidatePath("/messages");
      revalidatePath(`/messages/project/${projectId}`);
      return { message };
    } catch (error) {
      console.error("[graize-local] Failed to send project chat message:", error);
      return { error: "Your message didn't send. Make sure this project is still yours." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { error, data } = await context.supabase!
    .from("project_chat_messages")
    .insert({
      project_id: projectId,
      sender_kind: "owner",
      agent_id: null,
      sender_name: context.profile.name,
      content,
    })
    .select("id, project_id, sender_kind, agent_id, sender_name, content, created_at")
    .single();

  if (error || !data) {
    console.error("Failed to send project chat message:", error);
    return { error: "Your message didn't send. Check your connection and try again." };
  }

  revalidatePath("/messages");
  revalidatePath(`/messages/project/${projectId}`);
  const row = data as ProjectChatMessage;
  return { message: { ...row, id: Number(row.id) } };
}

export async function fetchNewProjectChatMessages(
  projectId: string,
  afterId: number,
): Promise<ProjectChatPollResult> {
  if (!isLocalBackend()) {
    return { messages: [] };
  }
  if (typeof projectId !== "string" || !UUID_REGEX.test(projectId)) {
    return { error: "That project chat link isn't valid." };
  }
  const safeAfterId = Number.isFinite(afterId) ? Math.max(0, Math.floor(afterId)) : 0;
  const userId = await requireLocalUserId();
  try {
    const messages = await localFetchNewProjectChatMessages(userId, projectId, safeAfterId);
    return { messages };
  } catch (error) {
    console.error("[graize-local] Failed to fetch new project chat messages:", error);
    return { error: "Couldn't check for new messages." };
  }
}

/**
 * Used by local mode's polling transport. Hosted Supabase projects receive new
 * messages through Supabase Realtime instead, so this is a no-op there.
 */
export async function fetchNewDirectMessages(
  conversationId: string,
  afterId: number,
): Promise<MessagesPollResult> {
  if (!isLocalBackend()) {
    return { messages: [] };
  }

  if (typeof conversationId !== "string" || !UUID_REGEX.test(conversationId)) {
    return { error: "That conversation link isn't valid." };
  }

  const safeAfterId = Number.isFinite(afterId)
    ? Math.max(0, Math.floor(afterId))
    : 0;

  const userId = await requireLocalUserId();

  try {
    const messages = await localFetchNewDirectMessages(
      userId,
      conversationId,
      safeAfterId,
    );
    return { messages };
  } catch (error) {
    console.error("[graize-local] Failed to fetch new direct messages:", error);
    return { error: "Couldn't check for new messages." };
  }
}
