import "server-only";

import { mkdirSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";

declare global {
  // Persist across Next.js dev hot reloads so we never open the same PGlite
  // data directory twice in one process.
  var __graizeLocalDbPromise: Promise<PGlite> | undefined;
  var __graizeLocalDbQueue: Promise<unknown> | undefined;
}

export function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string } | null;
  return (
    candidate?.code === "23505" ||
    /duplicate key|unique constraint/i.test(candidate?.message ?? "")
  );
}

export function getLocalDataDir(): string {
  const override = process.env.GRAIZE_LOCAL_DATA_DIR?.trim();
  return override || path.join(process.cwd(), ".data");
}

export function getLocalUploadsDir(): string {
  return path.join(getLocalDataDir(), "uploads");
}

const BOOTSTRAP_SQL = `
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end;
$$;

-- Minimal stand-ins for the Supabase-managed schemas the real migration expects.
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  encrypted_password text not null,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid
);

alter table storage.objects enable row level security;

create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

-- Local-only session and migration bookkeeping (never part of the Supabase schema).
create schema if not exists graize_local;

create table if not exists graize_local.sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists local_sessions_user_id_idx
  on graize_local.sessions (user_id);

create index if not exists local_sessions_expires_at_idx
  on graize_local.sessions (expires_at);

create table if not exists graize_local.migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.objects to anon;
`;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalThis.__graizeLocalDbQueue ?? Promise.resolve();
  const next = previous.then(task, task);
  globalThis.__graizeLocalDbQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function initialiseDatabase(): Promise<PGlite> {
  const dataDir = path.join(getLocalDataDir(), "pglite");
  mkdirSync(dataDir, { recursive: true });

  const db = new PGlite(dataDir);
  await db.waitReady;
  await db.exec(BOOTSTRAP_SQL);

  // Apply every SQL file in supabase/migrations in filename order, exactly as
  // the Supabase CLI would. This keeps the Supabase migration as the single
  // source of truth for the local database too.
  const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
  const migrationFiles = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const appliedResult = await db.query<{ name: string }>(
    "select name from graize_local.migrations",
  );
  const applied = new Set(appliedResult.rows.map((row) => row.name));

  for (const file of migrationFiles) {
    if (applied.has(file)) continue;

    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into graize_local.migrations (name) values ($1)", [
        file,
      ]);
    });
    console.info(`[graize-local] Applied migration ${file}`);
  }

  return db;
}

export async function getLocalDb(): Promise<PGlite> {
  if (!globalThis.__graizeLocalDbPromise) {
    globalThis.__graizeLocalDbPromise = initialiseDatabase().catch((error) => {
      // Allow a later request to retry after a transient failure instead of
      // caching the rejected promise forever.
      globalThis.__graizeLocalDbPromise = undefined;
      throw error;
    });
  }

  return globalThis.__graizeLocalDbPromise;
}

/**
 * Run a database task as the superuser (session/bookkeeping operations only).
 * All tasks are serialised through one queue because PGlite is a single
 * connection and we temporarily change the Postgres role/claims on it.
 */
export function withLocalAdmin<T>(task: (db: PGlite) => Promise<T>): Promise<T> {
  return enqueue(async () => {
    const db = await getLocalDb();
    await db.exec("reset role;");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    return task(db);
  });
}

/**
 * Run a database task as the `authenticated` role with auth.uid() set to the
 * given user. Row-level security from the Supabase migration is fully enforced,
 * so local mode exercises the exact same access rules as hosted Supabase.
 */
export function withLocalUser<T>(
  userId: string,
  task: (db: PGlite) => Promise<T>,
): Promise<T> {
  return enqueue(async () => {
    const db = await getLocalDb();
    await db.exec("reset role;");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      userId,
    ]);
    await db.exec("set role authenticated;");

    try {
      return await task(db);
    } finally {
      try {
        await db.exec("reset role;");
        await db.query("select set_config('request.jwt.claim.sub', '', false)");
      } catch (error) {
        console.error("[graize-local] Failed to reset database role:", error);
      }
    }
  });
}
