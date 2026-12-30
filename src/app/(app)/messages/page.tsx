import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Blocks,
  ChevronRight,
  CircleAlert,
  Lock,
  MessageCircle,
  Users,
} from "lucide-react";

import { startConversation } from "@/actions/messages";
import { Avatar } from "@/components/avatar";
import { AgentMascot } from "@/components/projects/agent-mascot";
import { requireProfile } from "@/lib/auth";
import { MASCOTS } from "@/lib/projects/blocks";
import {
  getClassmates,
  getConversationSummaries,
  getProjectChatSummaries,
} from "@/lib/data";
import {
  cn,
  formatInboxTimestamp,
} from "@/lib/utils";

export const metadata: Metadata = {
  title: "Messages",
};

const ERROR_MESSAGES: Record<string, string> = {
  classmates: "You can only chat with friends who are in one of your classes.",
  invalid: "We couldn't find that friend. Please try again.",
  failed: "We couldn't start that chat. Please try again.",
  config: "Messages aren't set up right now.",
};

type MessagesPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default async function MessagesPage({ searchParams }: MessagesPageProps) {
  const { supabase, userId } = await requireProfile();
  const [conversations, classmates, projectChats] = await Promise.all([
    getConversationSummaries(supabase, userId),
    getClassmates(supabase, userId),
    getProjectChatSummaries(supabase, userId),
  ]);
  const totalChats = projectChats.length + conversations.length;

  const params = await searchParams;
  const errorKey = typeof params.error === "string" ? params.error : undefined;
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] : undefined;

  return (
    <div>
      <header>
        <p className="eyebrow bg-mint-soft">Agent teams &amp; friends</p>
        <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
          My <span className="text-sky">Messages!</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-lg">
          Talk with your agent team in each project&apos;s group chat, and chat
          privately with classmates. Both stay just for you.
        </p>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border-2 border-clay/30 bg-clay-soft px-4 py-3.5 text-sm font-bold leading-relaxed text-ink"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
          {errorMessage}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
        <section aria-labelledby="conversation-list-heading">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="conversation-list-heading"
              className="text-2xl font-bold text-ink"
            >
              My chats
            </h2>
            <span className="rounded-full border-2 border-line bg-white px-3 py-1 text-sm font-extrabold text-muted">
              {totalChats} {totalChats === 1 ? "chat" : "chats"}
            </span>
          </div>

          {totalChats === 0 ? (
            <div className="relative mt-4 overflow-hidden rounded-[28px] border-2 border-dashed border-line-strong bg-white p-6 text-center sm:p-10">
              <div
                aria-hidden="true"
                className="dot-grid-ink pointer-events-none absolute right-0 top-0 h-40 w-40 opacity-60"
              />
              <div className="relative z-10 mx-auto max-w-md">
                <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-acid text-ink">
                  <Lock className="size-8" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-2xl font-bold leading-tight text-ink sm:text-3xl">
                  No chats yet — that&apos;s okay!
                </h3>
                <p className="mt-2 text-base font-medium leading-relaxed text-muted">
                  Make an AI project and its group chat with you and all its agents
                  appears here. Or go to a class, find a friend, and tap{" "}
                  <span className="font-extrabold text-ink">Chat</span> for a
                  private chat.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  <Link href="/projects" className="btn-primary">
                    <Blocks className="size-5" aria-hidden="true" />
                    Make a project
                  </Link>
                  <Link href="/classrooms" className="btn-outline">
                    <Users className="size-5" aria-hidden="true" />
                    See my classes
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {projectChats.length > 0 && (
                <section aria-labelledby="project-chats-heading">
                  <h3
                    id="project-chats-heading"
                    className="mb-2 flex items-center gap-1.5 px-1 text-xs font-extrabold uppercase tracking-wide text-muted"
                  >
                    <Blocks className="size-3.5" aria-hidden="true" />
                    Project group chats
                  </h3>
                  <div className="card overflow-hidden p-2">
                    <ul className="space-y-1">
                      {projectChats.map((chat) => {
                        const preview = chat.lastMessage
                          ? `${chat.lastMessageSenderName ?? "Someone"}: ${chat.lastMessage}`
                          : "No messages yet — press Run or say hello to your agents!";
                        const mascots =
                          chat.mascots.length > 0
                            ? chat.mascots.slice(0, 3)
                            : (["pip"] as const);
                        return (
                          <li key={chat.projectId}>
                            <Link
                              href={`/messages/project/${chat.projectId}`}
                              className="flex items-center gap-3.5 rounded-3xl px-3 py-3.5 transition hover:bg-sun-soft focus-visible:ring-4 focus-visible:ring-sun sm:px-4"
                            >
                              <span className="flex shrink-0 -space-x-2.5">
                                {mascots.map((mascotId, index) => (
                                  <span
                                    key={`${mascotId}-${index}`}
                                    className="grid size-11 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.15)]"
                                    style={{ backgroundColor: MASCOTS[mascotId].softColor }}
                                  >
                                    <AgentMascot mascot={mascotId} />
                                  </span>
                                ))}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                  <span className="truncate text-lg font-bold text-ink">
                                    {chat.title}
                                  </span>
                                  <span className="shrink-0 text-xs font-bold text-muted">
                                    {formatInboxTimestamp(chat.lastMessageAt)}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-sm font-bold text-muted">
                                  Project group chat · You + {chat.agentCount}{" "}
                                  {chat.agentCount === 1 ? "agent" : "agents"}
                                </span>
                                <span
                                  className={cn(
                                    "mt-1 block truncate text-base",
                                    chat.lastMessage
                                      ? "font-semibold text-ink/80"
                                      : "font-bold italic text-muted",
                                  )}
                                >
                                  {preview}
                                </span>
                              </span>
                              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sun-soft text-ink">
                                <ChevronRight className="size-5" aria-hidden="true" />
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              )}

              {conversations.length > 0 && (
                <section aria-labelledby="friend-chats-heading">
                  <h3
                    id="friend-chats-heading"
                    className="mb-2 flex items-center gap-1.5 px-1 text-xs font-extrabold uppercase tracking-wide text-muted"
                  >
                    <MessageCircle className="size-3.5" aria-hidden="true" />
                    Private chats with friends
                  </h3>
                  <div className="card overflow-hidden p-2">
                    <ul className="space-y-1">
                      {conversations.map((conversation) => {
                        const preview = conversation.lastMessage
                          ? `${
                              conversation.lastMessageSenderId === userId ? "You: " : ""
                            }${conversation.lastMessage}`
                          : "No messages yet — say hi!";

                        return (
                          <li key={conversation.conversationId}>
                            <Link
                              href={`/messages/${conversation.conversationId}`}
                              className="flex items-center gap-3.5 rounded-3xl px-3 py-3.5 transition hover:bg-sky-soft focus-visible:ring-4 focus-visible:ring-sun sm:px-4"
                            >
                              <Avatar profile={conversation.otherUser} size="lg" />
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                  <span className="truncate text-lg font-bold text-ink">
                                    {conversation.otherUser.name}
                                  </span>
                                  <span className="shrink-0 text-xs font-bold text-muted">
                                    {formatInboxTimestamp(conversation.lastMessageAt)}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-sm font-bold text-muted">
                                  @{conversation.otherUser.username}
                                </span>
                                <span
                                  className={cn(
                                    "mt-1 block truncate text-base",
                                    conversation.lastMessage
                                      ? "font-semibold text-ink/80"
                                      : "font-bold italic text-muted",
                                  )}
                                >
                                  {preview}
                                </span>
                              </span>
                              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sun-soft text-ink">
                                <ChevronRight className="size-5" aria-hidden="true" />
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              )}
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          <div className="card p-6">
            <p className="eyebrow bg-sun-soft">Make a friend smile</p>
            <h2 className="mt-4 text-3xl font-bold leading-tight text-ink">
              Say hi to a <span className="text-mint">classmate!</span>
            </h2>
            <p className="mt-2 text-base font-medium leading-relaxed text-muted">
              You can chat with anyone who is in one of your classes.
            </p>

            {classmates.length === 0 ? (
              <div className="mt-5 rounded-3xl border-2 border-dashed border-line-strong bg-paper/60 p-5 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-mint-soft text-mint">
                  <MessageCircle className="size-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-base font-bold text-ink">
                  No classmates to chat with yet.
                </p>
                <p className="mt-1 text-sm font-medium leading-relaxed text-muted">
                  Join a class with friends in it and they&apos;ll show up here!
                </p>
                <Link
                  href="/classrooms"
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-extrabold text-sky underline decoration-acid decoration-4 underline-offset-4"
                >
                  Go to my classes
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <ul className="chat-scrollbar mt-5 -mx-1 max-h-[460px] space-y-2 overflow-y-auto px-1">
                {classmates.map((classmate) => (
                  <li
                    key={classmate.id}
                    className="flex items-center gap-2.5 rounded-2xl bg-paper/70 p-2.5"
                  >
                    <Avatar profile={classmate} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-extrabold text-ink">
                        {classmate.name}
                      </span>
                      <span className="block truncate text-xs font-bold text-muted">
                        @{classmate.username} · {classmate.sharedClassrooms}{" "}
                        {classmate.sharedClassrooms === 1 ? "class" : "classes"}
                      </span>
                    </span>
                    <form action={startConversation} className="shrink-0">
                      <input type="hidden" name="otherUserId" value={classmate.id} />
                      <button
                        type="submit"
                        aria-label={`Chat with ${classmate.name}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#2B46C7] bg-sky px-3 py-2 text-xs font-extrabold text-white shadow-[0_3px_0_#2B46C7] transition hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-sun"
                      >
                        <MessageCircle className="size-4" aria-hidden="true" />
                        Chat
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
