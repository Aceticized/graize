import "server-only";

import { withLocalUser } from "@/lib/local/db";
import type {
  Classmate,
  ConversationDetail,
  ConversationSummary,
  DirectConversation,
  DirectMessage,
  Profile,
} from "@/lib/types";

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export type LocalStartConversationResult =
  | { ok: true; id: string }
  | { ok: false; reason: "not_allowed" | "failed" };

export async function localListClassmates(userId: string): Promise<Classmate[]> {
  return withLocalUser(userId, async (db) => {
    type Row = {
      id: string;
      username: string;
      name: string;
      avatar_url: string | null;
      shared_classrooms: number | string;
    };

    const result = await db.query<Row>(
      "select id, username, name, avatar_url, shared_classrooms from public.list_classmates()",
    );

    return result.rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      avatar_url: row.avatar_url,
      sharedClassrooms: Number(row.shared_classrooms),
    }));
  });
}

export async function localListConversations(
  userId: string,
): Promise<ConversationSummary[]> {
  return withLocalUser(userId, async (db) => {
    type Row = {
      conversation_id: string;
      other_user_id: string;
      other_username: string;
      other_name: string;
      other_avatar_url: string | null;
      last_message: string | null;
      last_message_at: Date | string | null;
      last_message_sender_id: string | null;
    };

    const result = await db.query<Row>(
      "select * from public.list_direct_conversations()",
    );

    return result.rows.map((row) => ({
      conversationId: row.conversation_id,
      otherUser: {
        id: row.other_user_id,
        username: row.other_username,
        name: row.other_name,
        avatar_url: row.other_avatar_url,
      },
      lastMessage: row.last_message,
      lastMessageAt: toIso(row.last_message_at),
      lastMessageSenderId: row.last_message_sender_id,
    }));
  });
}

export async function localGetConversationDetail(
  userId: string,
  conversationId: string,
): Promise<ConversationDetail | null> {
  return withLocalUser(userId, async (db) => {
    type ConversationRow = {
      id: string;
      user_a: string;
      user_b: string;
      created_at: Date | string;
      last_message_at: Date | string | null;
    };

    const conversationResult = await db.query<ConversationRow>(
      `select id, user_a, user_b, created_at, last_message_at
       from public.direct_conversations
       where id = $1`,
      [conversationId],
    );

    const row = conversationResult.rows[0];
    if (!row) return null;

    const otherUserId = row.user_a === userId ? row.user_b : row.user_a;

    type ProfileRow = {
      id: string;
      username: string;
      name: string;
      bio: string;
      avatar_url: string | null;
      created_at: Date | string;
      updated_at: Date | string;
    };

    const profileResult = await db.query<ProfileRow>(
      `select id, username, name, bio, avatar_url, created_at, updated_at
       from public.profiles
       where id = $1`,
      [otherUserId],
    );

    const profileRow = profileResult.rows[0];
    if (!profileRow) return null;

    const otherUser: Profile = {
      id: profileRow.id,
      username: profileRow.username,
      name: profileRow.name,
      bio: profileRow.bio,
      avatar_url: profileRow.avatar_url,
      created_at: toIso(profileRow.created_at) ?? "",
      updated_at: toIso(profileRow.updated_at) ?? "",
    };

    const conversation: DirectConversation = {
      id: row.id,
      user_a: row.user_a,
      user_b: row.user_b,
      created_at: toIso(row.created_at) ?? "",
      last_message_at: toIso(row.last_message_at),
    };

    type MessageRow = {
      id: number | string;
      conversation_id: string;
      sender_id: string;
      content: string;
      created_at: Date | string;
    };

    const messageResult = await db.query<MessageRow>(
      `select id, conversation_id, sender_id, content, created_at
       from (
         select id, conversation_id, sender_id, content, created_at
         from public.direct_messages
         where conversation_id = $1
         order by created_at desc, id desc
         limit 200
       ) recent
       order by recent.created_at asc, recent.id asc`,
      [conversationId],
    );

    const messages: DirectMessage[] = messageResult.rows.map((message) => ({
      id: Number(message.id),
      conversation_id: message.conversation_id,
      sender_id: message.sender_id,
      content: message.content,
      created_at: toIso(message.created_at) ?? "",
    }));

    return { conversation, otherUser, messages };
  });
}

export async function localGetOrCreateConversation(
  userId: string,
  otherUserId: string,
): Promise<LocalStartConversationResult> {
  try {
    return await withLocalUser(userId, async (db) => {
      const result = await db.query<{ id: string }>(
        "select public.get_or_create_direct_conversation($1) as id",
        [otherUserId],
      );
      return { ok: true as const, id: result.rows[0].id };
    });
  } catch (error) {
    const message = String((error as Error | null)?.message ?? "").toLowerCase();
    if (message.includes("share a classroom") || message.includes("choose someone else")) {
      return { ok: false, reason: "not_allowed" };
    }
    console.error("[graize-local] Failed to start conversation:", error);
    return { ok: false, reason: "failed" };
  }
}

export async function localSendDirectMessage(
  userId: string,
  conversationId: string,
  content: string,
): Promise<DirectMessage> {
  return withLocalUser(userId, async (db) => {
    type Row = {
      id: number | string;
      conversation_id: string;
      sender_id: string;
      content: string;
      created_at: Date | string;
    };

    const result = await db.query<Row>(
      `insert into public.direct_messages (conversation_id, sender_id, content)
       values ($1, $2, $3)
       returning id, conversation_id, sender_id, content, created_at`,
      [conversationId, userId, content],
    );

    const row = result.rows[0];
    return {
      id: Number(row.id),
      conversation_id: row.conversation_id,
      sender_id: row.sender_id,
      content: row.content,
      created_at: toIso(row.created_at) ?? "",
    };
  });
}

export async function localFetchNewDirectMessages(
  userId: string,
  conversationId: string,
  afterId: number,
): Promise<DirectMessage[]> {
  return withLocalUser(userId, async (db) => {
    type Row = {
      id: number | string;
      conversation_id: string;
      sender_id: string;
      content: string;
      created_at: Date | string;
    };

    const result = await db.query<Row>(
      `select id, conversation_id, sender_id, content, created_at
       from public.direct_messages
       where conversation_id = $1 and id > $2
       order by id asc
       limit 100`,
      [conversationId, afterId],
    );

    return result.rows.map((row) => ({
      id: Number(row.id),
      conversation_id: row.conversation_id,
      sender_id: row.sender_id,
      content: row.content,
      created_at: toIso(row.created_at) ?? "",
    }));
  });
}
