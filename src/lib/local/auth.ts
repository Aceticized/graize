import "server-only";

import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";

import { AUTH_EMAIL_DOMAIN } from "@/lib/constants";
import { isUniqueViolation, withLocalAdmin } from "@/lib/local/db";

export const LOCAL_SESSION_COOKIE = "graize_local_session";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

function verifyPassword(password: string, encoded: string): boolean {
  const [scheme, saltHex, hashHex] = encoded.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    if (salt.length === 0 || expected.length === 0) return false;

    const actual = scryptSync(password, salt, expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type LocalSignUpResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "username_taken" | "failed" };

export async function createLocalUser(input: {
  name: string;
  username: string;
  password: string;
}): Promise<LocalSignUpResult> {
  const email = usernameToEmail(input.username);

  try {
    const userId = await withLocalAdmin(async (db) => {
      const result = await db.query<{ id: string }>(
        `insert into auth.users (email, encrypted_password, raw_user_meta_data)
         values ($1, $2, $3::jsonb)
         returning id`,
        [
          email,
          hashPassword(input.password),
          JSON.stringify({ name: input.name, username: input.username }),
        ],
      );
      return result.rows[0].id;
    });

    return { ok: true, userId };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, reason: "username_taken" };
    }
    console.error("[graize-local] Failed to create local user:", error);
    return { ok: false, reason: "failed" };
  }
}

export async function verifyLocalCredentials(
  username: string,
  password: string,
): Promise<string | null> {
  const email = usernameToEmail(username);

  const result = await withLocalAdmin((db) =>
    db.query<{ id: string; encrypted_password: string }>(
      "select id, encrypted_password from auth.users where email = $1",
      [email],
    ),
  );

  const account = result.rows[0];
  if (!account || !verifyPassword(password, account.encrypted_password)) {
    return null;
  }

  return account.id;
}

export async function startLocalSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);

  await withLocalAdmin(async (db) => {
    await db.query("delete from graize_local.sessions where expires_at < now()");
    await db.query(
      `insert into graize_local.sessions (token_hash, user_id, expires_at)
       values ($1, $2, now() + interval '30 days')`,
      [tokenHash, userId],
    );
  });

  const cookieStore = await cookies();
  cookieStore.set(LOCAL_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function getLocalSessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
  if (!token) return null;

  const tokenHash = hashSessionToken(token);

  const result = await withLocalAdmin((db) =>
    db.query<{ user_id: string; expires_at: Date | string }>(
      "select user_id, expires_at from graize_local.sessions where token_hash = $1",
      [tokenHash],
    ),
  );

  const session = result.rows[0];
  if (!session) return null;

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await withLocalAdmin((db) =>
      db.query("delete from graize_local.sessions where token_hash = $1", [
        tokenHash,
      ]),
    );
    return null;
  }

  return session.user_id;
}

export async function endLocalSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;

  if (token) {
    const tokenHash = hashSessionToken(token);
    await withLocalAdmin((db) =>
      db.query("delete from graize_local.sessions where token_hash = $1", [
        tokenHash,
      ]),
    );
  }

  cookieStore.set(LOCAL_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 0,
  });
}
