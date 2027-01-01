"use server";

import { revalidatePath } from "next/cache";

import { getActionUser, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import type {
  ProjectCommentResult,
  ProjectLikeResult,
  ProjectStarResult,
} from "@/lib/form-state";
import {
  localAddProjectComment,
  localDeleteProjectComment,
  localToggleProjectLike,
  localToggleProjectStar,
} from "@/lib/local/project-social";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COMMENT_LENGTH = 1000;

function validId(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export async function toggleProjectLike(projectId: string): Promise<ProjectLikeResult> {
  if (!validId(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const result = await localToggleProjectLike(userId, projectId);
      if (!result.ok) return { ok: false, error: result.error };
      revalidatePath(`/projects/${projectId}/view`);
      revalidatePath("/projects");
      return { ok: true, liked: result.liked, likeCount: result.likeCount };
    } catch (error) {
      console.error("[graize-local] Failed to toggle project like:", error);
      return { ok: false, error: "We couldn't update that like. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  try {
    const { data: project } = await supabase
      .from("projects")
      .select("owner_id, published")
      .eq("id", projectId)
      .maybeSingle();
    const row = project as { owner_id: string; published: boolean } | null;
    if (!row) return { ok: false, error: "That project couldn't be found." };
    if (!row.published) return { ok: false, error: "Only published projects can be liked." };
    if (row.owner_id === userId) {
      return { ok: false, error: "You can't like your own project." };
    }

    const { data: existing } = await supabase
      .from("project_likes")
      .select("project_id")
      .eq("project_id", projectId)
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("project_likes")
        .delete()
        .eq("project_id", projectId)
        .eq("user_id", userId);
      if (error) {
        console.error("Failed to remove project like:", error);
        return { ok: false, error: "We couldn't update that like. Please try again." };
      }
    } else {
      const { error } = await supabase
        .from("project_likes")
        .insert({ project_id: projectId, user_id: userId });
      if (error) {
        console.error("Failed to add project like:", error);
        return { ok: false, error: "We couldn't update that like. Please try again." };
      }
    }

    const { count } = await supabase
      .from("project_likes")
      .select("*", { count: "exact", head: true })
      .eq("project_id", projectId);
    revalidatePath(`/projects/${projectId}/view`);
    revalidatePath("/projects");
    return { ok: true, liked: !existing, likeCount: count ?? 0 };
  } catch (error) {
    console.error("Failed to toggle project like:", error);
    return { ok: false, error: "We couldn't update that like. Please try again." };
  }
}

export async function toggleProjectStar(projectId: string): Promise<ProjectStarResult> {
  if (!validId(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const result = await localToggleProjectStar(userId, projectId);
      if (!result.ok) return { ok: false, error: result.error };
      revalidatePath(`/projects/${projectId}/view`);
      revalidatePath("/profile");
      return { ok: true, starred: result.starred };
    } catch (error) {
      console.error("[graize-local] Failed to toggle project star:", error);
      return { ok: false, error: "We couldn't update that star. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  try {
    const { data: project } = await supabase
      .from("projects")
      .select("owner_id, published")
      .eq("id", projectId)
      .maybeSingle();
    const row = project as { owner_id: string; published: boolean } | null;
    if (!row) return { ok: false, error: "That project couldn't be found." };
    if (!row.published) return { ok: false, error: "Only published projects can be starred." };
    if (row.owner_id === userId) {
      return { ok: false, error: "You can't star your own project." };
    }

    const { data: existing } = await supabase
      .from("project_stars")
      .select("project_id")
      .eq("project_id", projectId)
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("project_stars")
        .delete()
        .eq("project_id", projectId)
        .eq("user_id", userId);
      if (error) {
        console.error("Failed to remove project star:", error);
        return { ok: false, error: "We couldn't update that star. Please try again." };
      }
    } else {
      const { error } = await supabase
        .from("project_stars")
        .insert({ project_id: projectId, user_id: userId });
      if (error) {
        console.error("Failed to add project star:", error);
        return { ok: false, error: "We couldn't update that star. Please try again." };
      }
    }

    revalidatePath(`/projects/${projectId}/view`);
    revalidatePath("/profile");
    return { ok: true, starred: !existing };
  } catch (error) {
    console.error("Failed to toggle project star:", error);
    return { ok: false, error: "We couldn't update that star. Please try again." };
  }
}

export async function addProjectComment(
  projectId: string,
  rawContent: string,
): Promise<ProjectCommentResult> {
  if (!validId(projectId)) {
    return { ok: false, error: "That project couldn't be found." };
  }
  const content = typeof rawContent === "string" ? rawContent.trim() : "";
  if (!content) return { ok: false, error: "Write something before posting your comment." };
  if (content.length > MAX_COMMENT_LENGTH) {
    return { ok: false, error: `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.` };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const result = await localAddProjectComment(userId, projectId, content);
      if (!result.ok) return { ok: false, error: result.error };
      revalidatePath(`/projects/${projectId}/view`);
      return {
        ok: true,
        comment: result.comment,
        commentCount: result.commentCount,
      };
    } catch (error) {
      console.error("[graize-local] Failed to add project comment:", error);
      return { ok: false, error: "We couldn't post that comment. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };
  const { supabase, userId } = await getActionUser();
  try {
    const { data: project } = await supabase
      .from("projects")
      .select("published")
      .eq("id", projectId)
      .maybeSingle();
    if (!project || !(project as { published: boolean }).published) {
      return { ok: false, error: "Only published projects can be commented on." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, username, name, avatar_url")
      .eq("id", userId)
      .maybeSingle();
    const author = profile as {
      id: string;
      username: string;
      name: string;
      avatar_url: string | null;
    } | null;
    if (!author) return { ok: false, error: "Your profile couldn't be found." };

    const { data: inserted, error } = await supabase
      .from("project_comments")
      .insert({ project_id: projectId, author_id: userId, content })
      .select("id, project_id, content, created_at")
      .single();
    if (error || !inserted) {
      console.error("Failed to add project comment:", error);
      return { ok: false, error: "We couldn't post that comment. Please try again." };
    }
    const row = inserted as {
      id: string;
      project_id: string;
      content: string;
      created_at: string;
    };
    const { count } = await supabase
      .from("project_comments")
      .select("*", { count: "exact", head: true })
      .eq("project_id", projectId);
    revalidatePath(`/projects/${projectId}/view`);
    return {
      ok: true,
      comment: {
        id: row.id,
        project_id: row.project_id,
        author_id: author.id,
        author_username: author.username,
        author_name: author.name,
        author_avatar_url: author.avatar_url,
        content: row.content,
        created_at: row.created_at,
      },
      commentCount: count ?? 0,
    };
  } catch (error) {
    console.error("Failed to add project comment:", error);
    return { ok: false, error: "We couldn't post that comment. Please try again." };
  }
}

export async function deleteProjectComment(
  projectId: string,
  commentId: string,
): Promise<ProjectCommentResult> {
  if (!validId(projectId) || !validId(commentId)) {
    return { ok: false, error: "That comment couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const deleted = await localDeleteProjectComment(userId, projectId, commentId);
      if (!deleted) {
        return { ok: false, error: "You can't delete that comment." };
      }
      revalidatePath(`/projects/${projectId}/view`);
      return { ok: true };
    } catch (error) {
      console.error("[graize-local] Failed to delete project comment:", error);
      return { ok: false, error: "We couldn't delete that comment. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { ok: false, error: SUPABASE_SETUP_MESSAGE };
  const { supabase } = await getActionUser();
  try {
    const { data, error } = await supabase
      .from("project_comments")
      .delete()
      .eq("id", commentId)
      .eq("project_id", projectId)
      .select("id");
    if (error || !Array.isArray(data) || data.length === 0) {
      return { ok: false, error: "You can't delete that comment." };
    }
    revalidatePath(`/projects/${projectId}/view`);
    return { ok: true };
  } catch (error) {
    console.error("Failed to delete project comment:", error);
    return { ok: false, error: "We couldn't delete that comment. Please try again." };
  }
}
