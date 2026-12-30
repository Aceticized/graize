"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getActionUser, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import {
  AVATAR_BUCKET,
  AVATAR_EXTENSIONS,
  AVATAR_MIME_TYPES,
  MAX_AVATAR_BYTES,
} from "@/lib/constants";
import type { ActionResult, ProfileFormState } from "@/lib/form-state";
import {
  deleteLocalAvatar,
  localAvatarFileNameFromUrl,
  localAvatarUrl,
  saveLocalAvatar,
} from "@/lib/local/avatar";
import {
  localGetAvatarUrl,
  localSetAvatarUrl,
  localUpdateProfile,
} from "@/lib/local/data";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";
import { profileUpdateSchema } from "@/lib/validation";

type AllowedAvatarMime = (typeof AVATAR_MIME_TYPES)[number];

function isAllowedAvatarMime(value: string): value is AllowedAvatarMime {
  return (AVATAR_MIME_TYPES as readonly string[]).includes(value);
}

function storagePathFromAvatarUrl(avatarUrl: string | null): string | null {
  if (!avatarUrl) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const index = avatarUrl.indexOf(marker);
  if (index === -1) return null;
  const rawPath = avatarUrl.slice(index + marker.length).split("?")[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

export async function updateProfile(
  _previousState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const parsed = profileUpdateSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    bio: String(formData.get("bio") ?? ""),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as ProfileFormState["errors"],
    };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const saved = await localUpdateProfile(
      userId,
      parsed.data.name,
      parsed.data.bio,
    );

    if (!saved) {
      return { message: "Oops! We couldn't save your profile. Please try again." };
    }

    revalidatePath("/", "layout");
    return { success: true, message: "Saved! Your profile looks great." };
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();

  const { data, error } = await supabase
    .from("profiles")
    .update({ name: parsed.data.name, bio: parsed.data.bio })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to update profile:", error);
    return { message: "Oops! We couldn't save your profile. Please try again." };
  }

  revalidatePath("/", "layout");
  return { success: true, message: "Profile updated." };
}

export async function uploadAvatar(formData: FormData): Promise<ActionResult> {
  const file = formData.get("avatar");

  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a photo to upload." };
  }

  if (!isAllowedAvatarMime(file.type)) {
    return { error: "Please choose a JPG, PNG, or WebP image." };
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return { error: "That photo is larger than 2 MB. Pick a smaller one and try again." };
  }

  const extension = AVATAR_EXTENSIONS[file.type];
  const fileName = `${crypto.randomUUID()}.${extension}`;

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();

    try {
      const data = Buffer.from(await file.arrayBuffer());
      await saveLocalAvatar(userId, fileName, data);

      const previousUrl = await localGetAvatarUrl(userId);
      const saved = await localSetAvatarUrl(
        userId,
        localAvatarUrl(userId, fileName),
      );

      if (!saved) {
        await deleteLocalAvatar(userId, fileName);
        return { error: "We couldn't save your new photo. Please try again." };
      }

      const previousFileName = localAvatarFileNameFromUrl(userId, previousUrl);
      if (previousFileName && previousFileName !== fileName) {
        await deleteLocalAvatar(userId, previousFileName);
      }

      revalidatePath("/", "layout");
      return {};
    } catch (error) {
      console.error("[graize-local] Failed to save avatar:", error);
      await deleteLocalAvatar(userId, fileName);
      return { error: "We couldn't save your new photo. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) {
    return { error: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();
  const storagePath = `${userId}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    console.error("Avatar upload failed:", uploadError);
    return { error: "We couldn't upload that photo. Please try again." };
  }

  const { data: current, error: currentError } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", userId)
    .maybeSingle();

  if (currentError) {
    console.error("Failed to read current avatar:", currentError);
    await supabase.storage.from(AVATAR_BUCKET).remove([storagePath]);
    return { error: "We couldn't update your photo. Please try again." };
  }

  const { data: publicUrlData } = supabase.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(storagePath);

  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrlData.publicUrl })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    console.error("Failed to save avatar URL:", updateError);
    await supabase.storage.from(AVATAR_BUCKET).remove([storagePath]);
    return { error: "We couldn't save your new photo. Please try again." };
  }

  const previousPath = storagePathFromAvatarUrl(
    (current as { avatar_url: string | null } | null)?.avatar_url ?? null,
  );

  if (previousPath && previousPath !== storagePath && previousPath.startsWith(`${userId}/`)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
  }

  revalidatePath("/", "layout");
  return {};
}

export async function removeAvatar(): Promise<ActionResult> {
  if (isLocalBackend()) {
    const userId = await requireLocalUserId();

    try {
      const previousUrl = await localGetAvatarUrl(userId);
      if (!previousUrl) return {};

      const saved = await localSetAvatarUrl(userId, null);
      if (!saved) {
        return { error: "We couldn't remove your photo. Please try again." };
      }

      const previousFileName = localAvatarFileNameFromUrl(userId, previousUrl);
      if (previousFileName) {
        await deleteLocalAvatar(userId, previousFileName);
      }

      revalidatePath("/", "layout");
      return {};
    } catch (error) {
      console.error("[graize-local] Failed to remove avatar:", error);
      return { error: "We couldn't remove your photo. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) {
    return { error: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();

  const { data: current, error: currentError } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", userId)
    .maybeSingle();

  if (currentError) {
    console.error("Failed to read current avatar:", currentError);
    return { error: "We couldn't remove your photo. Please try again." };
  }

  const previousUrl = (current as { avatar_url: string | null } | null)?.avatar_url ?? null;
  if (!previousUrl) return {};

  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: null })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    console.error("Failed to remove avatar URL:", updateError);
    return { error: "We couldn't remove your photo. Please try again." };
  }

  const previousPath = storagePathFromAvatarUrl(previousUrl);
  if (previousPath && previousPath.startsWith(`${userId}/`)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
  }

  revalidatePath("/", "layout");
  return {};
}
