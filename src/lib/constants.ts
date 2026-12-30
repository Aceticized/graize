export const APP_NAME = "Graize";

/**
 * Usernames are the only login identifier in Graize, so each one is mapped to a
 * deterministic internal email address for Supabase Auth. No mail is ever sent
 * to this domain; email confirmation is disabled for this flow.
 */
export const AUTH_EMAIL_DOMAIN = "users.graize.app";

/** No 0/O/1/I, so codes are easy to read aloud and type. */
export const CLASSROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CLASSROOM_CODE_LENGTH = 6;
export const CLASSROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const AVATAR_BUCKET = "avatars";
export const AVATAR_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const AVATAR_EXTENSIONS: Record<(typeof AVATAR_MIME_TYPES)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_MESSAGE_LENGTH = 2000;
