import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { getLocalUploadsDir } from "@/lib/local/db";

export const AVATAR_FILE_NAME_REGEX =
  /^[a-zA-Z0-9-]+\.(?:jpg|jpeg|png|webp)$/;
export const AVATAR_USER_ID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function avatarsRoot() {
  return path.join(getLocalUploadsDir(), "avatars");
}

function avatarFilePath(userId: string, fileName: string) {
  return path.join(avatarsRoot(), userId, fileName);
}

export function localAvatarUrl(userId: string, fileName: string): string {
  return `/api/avatars/${userId}/${fileName}`;
}

export function localAvatarFileNameFromUrl(
  userId: string,
  avatarUrl: string | null,
): string | null {
  if (!avatarUrl) return null;

  const prefix = `/api/avatars/${userId}/`;
  if (!avatarUrl.startsWith(prefix)) return null;

  const fileName = avatarUrl.slice(prefix.length).split("?")[0];
  return AVATAR_FILE_NAME_REGEX.test(fileName) ? fileName : null;
}

export async function saveLocalAvatar(
  userId: string,
  fileName: string,
  data: Buffer,
): Promise<void> {
  const directory = path.join(avatarsRoot(), userId);
  await mkdir(directory, { recursive: true });
  await writeFile(avatarFilePath(userId, fileName), data);
}

export async function deleteLocalAvatar(
  userId: string,
  fileName: string,
): Promise<void> {
  try {
    await rm(avatarFilePath(userId, fileName), { force: true });
  } catch (error) {
    console.error("[graize-local] Failed to remove local avatar:", error);
  }
}

export async function readLocalAvatar(
  userId: string,
  fileName: string,
): Promise<Buffer | null> {
  if (
    !AVATAR_USER_ID_REGEX.test(userId) ||
    !AVATAR_FILE_NAME_REGEX.test(fileName)
  ) {
    return null;
  }

  try {
    return await readFile(avatarFilePath(userId, fileName));
  } catch {
    return null;
  }
}
