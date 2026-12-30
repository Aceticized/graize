import Link from "next/link";
import { Crown, MessageCircle } from "lucide-react";

import { startConversation } from "@/actions/messages";
import { Avatar } from "@/components/avatar";
import type { ClassroomMember } from "@/lib/types";
import { cn } from "@/lib/utils";

type MembersListProps = {
  members: ClassroomMember[];
  currentUserId: string;
  showMessage?: boolean;
  className?: string;
};

export function MembersList({
  members,
  currentUserId,
  showMessage = false,
  className,
}: MembersListProps) {
  return (
    <ul className={cn("space-y-1", className)}>
      {members.map((member) => {
        const isYou = member.userId === currentUserId;
        const isOwner = member.role === "owner";

        return (
          <li
            key={member.userId}
            className="flex items-center gap-2 rounded-2xl border-2 border-transparent px-2 py-2 transition hover:border-line hover:bg-paper sm:gap-3"
          >
            <Link
              href={`/profile/${member.profile.username}`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:ring-4 focus-visible:ring-acid"
            >
              <Avatar profile={member.profile} size="md" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-ink">
                    {member.profile.name}
                  </span>
                  {isYou && (
                    <span className="shrink-0 rounded-full bg-acid px-2 py-0.5 text-[10px] font-extrabold text-ink">
                      You
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs font-semibold text-muted">
                  @{member.profile.username}
                </span>
              </span>
            </Link>

            {isOwner && (
              <span
                role="img"
                aria-label="Classroom owner"
                title="Classroom owner"
                className="grid size-7 shrink-0 place-items-center rounded-full bg-acid/70 text-ink"
              >
                <Crown className="size-3.5" aria-hidden="true" />
              </span>
            )}

            {showMessage && !isYou && (
              <form action={startConversation} className="shrink-0">
                <input type="hidden" name="otherUserId" value={member.userId} />
                <button
                  type="submit"
                  aria-label={`Chat with ${member.profile.name}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#2B46C7] bg-sky px-3 py-2 text-xs font-extrabold text-white shadow-[0_3px_0_#2B46C7] transition hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-sun"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Chat
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
