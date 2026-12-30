import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Lock } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { DmRoom } from "@/components/messages/dm-room";
import { requireProfile } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import { getConversationDetail } from "@/lib/data";

export const metadata: Metadata = {
  title: "Private chat",
};

type ConversationPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ConversationPage({ params }: ConversationPageProps) {
  const { supabase, userId, profile } = await requireProfile();
  const { id } = await params;
  const detail = await getConversationDetail(supabase, id, userId);

  if (!detail) {
    notFound();
  }

  const { otherUser, messages } = detail;

  const currentUser = {
    id: profile.id,
    username: profile.username,
    name: profile.name,
    avatar_url: profile.avatar_url,
  };
  const otherSummary = {
    id: otherUser.id,
    username: otherUser.username,
    name: otherUser.name,
    avatar_url: otherUser.avatar_url,
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/messages"
        className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        My messages
      </Link>

      <header className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar profile={otherUser} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold leading-tight text-ink sm:text-[2rem]">
              {otherUser.name}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-muted">
              @{otherUser.username}
              <span aria-hidden="true">·</span>
              <Lock className="size-3.5" aria-hidden="true" />
              Private chat
            </p>
          </div>
        </div>

        <Link
          href={`/profile/${otherUser.username}`}
          className="btn-outline self-start px-4 py-2.5 text-xs sm:self-auto"
        >
          See profile
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </header>

      <div className="mt-5">
        <DmRoom
          conversationId={id}
          currentUser={currentUser}
          otherUser={otherSummary}
          initialMessages={messages}
          localMode={isLocalBackend()}
        />
      </div>
    </div>
  );
}
