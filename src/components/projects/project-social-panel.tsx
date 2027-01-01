"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  GitFork,
  Heart,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  Send,
  Star,
  Trash2,
} from "lucide-react";

import {
  addProjectComment,
  deleteProjectComment,
  toggleProjectLike,
  toggleProjectStar,
} from "@/actions/project-social";
import { remixProject } from "@/actions/projects";
import { Avatar } from "@/components/avatar";
import type { ProjectSocialState } from "@/lib/types";
import { cn } from "@/lib/utils";

type ProjectSocialPanelProps = {
  projectId: string;
  published: boolean;
  isOwner: boolean;
  viewerId: string;
  initial: ProjectSocialState;
};

function formatCommentDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

export function ProjectSocialPanel({
  projectId,
  published,
  isOwner,
  viewerId,
  initial,
}: ProjectSocialPanelProps) {
  const router = useRouter();
  const [liked, setLiked] = useState(initial.viewerLiked);
  const [likeCount, setLikeCount] = useState(initial.likeCount);
  const [starred, setStarred] = useState(initial.viewerStarred);
  const [comments, setComments] = useState(initial.comments);
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!published) return null;

  async function handleLike() {
    if (busy) return;
    setError(null);
    setBusy("like");
    try {
      const result = await toggleProjectLike(projectId);
      if (!result.ok) {
        setError(result.error ?? "We couldn't update that like.");
        return;
      }
      if (typeof result.liked === "boolean") setLiked(result.liked);
      if (typeof result.likeCount === "number") setLikeCount(result.likeCount);
      router.refresh();
    } catch {
      setError("We couldn't update that like. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleStar() {
    if (busy) return;
    setError(null);
    setBusy("star");
    try {
      const result = await toggleProjectStar(projectId);
      if (!result.ok) {
        setError(result.error ?? "We couldn't update that star.");
        return;
      }
      if (typeof result.starred === "boolean") setStarred(result.starred);
      router.refresh();
    } catch {
      setError("We couldn't update that star. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRemix() {
    if (busy) return;
    setError(null);
    setBusy("remix");
    try {
      const result = await remixProject(projectId);
      if (!result.ok || !result.projectId) {
        setError(result.error ?? "We couldn't remix that project.");
        return;
      }
      router.push(`/projects/${result.projectId}`);
    } catch {
      setError("We couldn't remix that project. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCommentSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = commentText.trim();
    if (!content || busy) return;
    setError(null);
    setBusy("comment");
    try {
      const result = await addProjectComment(projectId, content);
      if (!result.ok || !result.comment) {
        setError(result.error ?? "We couldn't post that comment.");
        return;
      }
      setComments((current) => [...current, result.comment!]);
      setCommentText("");
      router.refresh();
    } catch {
      setError("We couldn't post that comment. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (busy) return;
    if (!window.confirm("Delete this comment?")) return;
    setError(null);
    setBusy(`delete:${commentId}`);
    try {
      const result = await deleteProjectComment(projectId, commentId);
      if (!result.ok) {
        setError(result.error ?? "We couldn't delete that comment.");
        return;
      }
      setComments((current) => current.filter((comment) => comment.id !== commentId));
      router.refresh();
    } catch {
      setError("We couldn't delete that comment. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-label="Likes, stars, and comments"
      className="mt-6 rounded-[28px] border-2 border-line bg-white p-5 shadow-[0_5px_0_var(--color-line)] sm:p-7"
    >
      <div className="flex flex-col gap-4 border-b-2 border-line pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="eyebrow bg-clay-soft">
            <Heart className="size-3.5" aria-hidden="true" />
            Project love
          </p>
          <h2 className="mt-3 text-2xl font-bold leading-tight text-ink sm:text-3xl">
            Like, star, or remix it
          </h2>
          <p className="mt-1.5 max-w-xl text-sm font-medium leading-relaxed text-muted">
            {isOwner
              ? "This is your published project. Other creators can like, comment on, star, and remix it."
              : "Give this project a like, save it privately to your profile with a star, or remix it into your own studio to change and run it."}
          </p>
        </div>

        {!isOwner && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLike}
              disabled={busy !== null}
              aria-pressed={liked}
              aria-label={liked ? "Unlike this project" : "Like this project"}
              className={cn(
                "inline-flex items-center gap-2 rounded-2xl border-2 px-4 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-60",
                liked
                  ? "border-clay bg-clay-soft text-ink"
                  : "border-line-strong bg-white text-ink hover:border-ink",
              )}
            >
              {busy === "like" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Heart
                  className={cn("size-4", liked && "fill-clay text-clay")}
                  aria-hidden="true"
                />
              )}
              {liked ? "Liked" : "Like"}
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs tabular-nums">
                {likeCount}
              </span>
            </button>

            <button
              type="button"
              onClick={handleStar}
              disabled={busy !== null}
              aria-pressed={starred}
              aria-label={starred ? "Remove star from this project" : "Star this project"}
              title="Stars are private and only show on your own profile."
              className={cn(
                "inline-flex items-center gap-2 rounded-2xl border-2 px-4 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-60",
                starred
                  ? "border-acid bg-sun-soft text-ink"
                  : "border-line-strong bg-white text-ink hover:border-ink",
              )}
            >
              {busy === "star" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Star
                  className={cn("size-4", starred && "fill-acid text-ink")}
                  aria-hidden="true"
                />
              )}
              {starred ? "Starred" : "Star"}
            </button>

            <button
              type="button"
              onClick={handleRemix}
              disabled={busy !== null}
              className="btn-primary px-4 py-2.5"
            >
              {busy === "remix" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <GitFork className="size-4" aria-hidden="true" />
              )}
              Remix project
            </button>
          </div>
        )}
      </div>

      {!isOwner && (
        <p className="mt-3 flex items-start gap-2 text-xs font-bold leading-snug text-muted">
          <LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Stars are private: only you can see the projects you star on your own
          profile. Remixing makes your own copy to edit and run.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl border-2 border-clay/30 bg-clay-soft px-4 py-3 text-sm font-bold text-ink"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-clay" aria-hidden="true" />
          {error}
        </p>
      )}

      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xl font-bold leading-none text-ink">Comments</h3>
          <span className="rounded-full border-2 border-line bg-paper px-2.5 py-0.5 text-xs font-extrabold text-muted">
            <MessageCircle className="mr-1 inline size-3" aria-hidden="true" />
            {comments.length}
          </span>
        </div>

        <form onSubmit={handleCommentSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor={`project-comment-${projectId}`} className="sr-only">
              Write a comment
            </label>
            <textarea
              id={`project-comment-${projectId}`}
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              maxLength={1000}
              rows={2}
              placeholder={
                isOwner
                  ? "Reply to comments or add a note about your project…"
                  : "Say something nice or ask how this project works…"
              }
              className="field min-h-20 resize-y"
            />
          </div>
          <button
            type="submit"
            disabled={busy !== null || !commentText.trim()}
            className="btn-primary shrink-0 self-start px-4 py-3 sm:self-auto"
          >
            {busy === "comment" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            Post comment
          </button>
        </form>

        {comments.length === 0 ? (
          <p className="mt-4 rounded-2xl border-2 border-dashed border-line-strong bg-paper/70 p-4 text-sm font-semibold text-muted">
            No comments yet. Be the first to say something!
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {comments.map((comment) => {
              const canDelete = comment.author_id === viewerId || isOwner;
              const deleting = busy === `delete:${comment.id}`;
              return (
                <li
                  key={comment.id}
                  className="rounded-2xl border-2 border-line bg-paper/60 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        profile={{
                          username: comment.author_username,
                          name: comment.author_name,
                          avatar_url: comment.author_avatar_url,
                        }}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-ink">
                          {comment.author_name}
                          <span className="ml-1.5 font-bold text-muted">
                            @{comment.author_username}
                          </span>
                        </p>
                        <p className="text-[11px] font-bold text-muted">
                          {formatCommentDate(comment.created_at)}
                        </p>
                      </div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(comment.id)}
                        disabled={busy !== null}
                        aria-label={`Delete comment by ${comment.author_name}`}
                        title="Delete comment"
                        className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deleting ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-ink">
                    {comment.content}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
