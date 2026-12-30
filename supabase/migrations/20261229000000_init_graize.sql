-- Graize initial schema
-- Accounts (Supabase Auth), profiles, classrooms, classroom membership, messages, and avatars.

-- ============================================================
-- Helpers
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- Profiles
-- ============================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9_]{3,20}$'),
  name text not null
    check (char_length(btrim(name)) between 2 and 50),
  bio text not null default ''
    check (char_length(bio) <= 280),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- The username is also the login handle (mapped to an internal auth email), so it
-- must never drift away from the auth account after sign-up.
create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id then
    raise exception 'Profile id cannot be changed';
  end if;

  if new.username <> old.username then
    raise exception 'Usernames cannot be changed';
  end if;

  return new;
end;
$$;

create trigger profiles_protect_identity
  before update on public.profiles
  for each row
  execute function public.protect_profile_identity();

-- Create a profile automatically whenever a Supabase Auth user signs up.
-- The app passes { name, username } in raw_user_meta_data at sign-up time.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_name text;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1))));
  v_name := btrim(coalesce(new.raw_user_meta_data ->> 'name', v_username));

  insert into public.profiles (id, username, name)
  values (new.id, v_username, v_name);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ============================================================
-- Classrooms
-- ============================================================

create table public.classrooms (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (char_length(btrim(name)) between 3 and 60),
  -- Six characters from an unambiguous alphabet (no 0/O/1/I).
  code text not null unique
    check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index classrooms_owner_id_idx on public.classrooms (owner_id);

alter table public.classrooms enable row level security;

create table public.classroom_members (
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (classroom_id, user_id)
);

create index classroom_members_user_id_idx on public.classroom_members (user_id);

alter table public.classroom_members enable row level security;

-- Membership checks live in SECURITY DEFINER helpers so RLS policies on
-- classroom_members can call them without recursing into their own policy.
create or replace function public.is_classroom_member(target_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classroom_members m
    where m.classroom_id = target_classroom_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_classroom_owner(target_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classrooms c
    where c.id = target_classroom_id
      and c.owner_id = (select auth.uid())
  );
$$;

create or replace function public.add_classroom_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.classroom_members (classroom_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (classroom_id, user_id) do update set role = 'owner';

  return new;
end;
$$;

create trigger on_classroom_created
  after insert on public.classrooms
  for each row
  execute function public.add_classroom_owner();

-- Joining is done through this RPC rather than direct inserts so that a user
-- can only add themselves to a classroom if they know its current join code.
create or replace function public.join_classroom(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_classroom_id uuid;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to join a classroom.' using errcode = '42501';
  end if;

  select c.id
  into v_classroom_id
  from public.classrooms c
  where c.code = upper(btrim(coalesce(p_code, '')));

  if v_classroom_id is null then
    raise exception 'No classroom found with that code.' using errcode = 'P0002';
  end if;

  insert into public.classroom_members (classroom_id, user_id, role)
  values (v_classroom_id, v_user_id, 'member')
  on conflict (classroom_id, user_id) do nothing;

  return v_classroom_id;
end;
$$;

-- ============================================================
-- Messages
-- ============================================================

create table public.messages (
  id bigint generated always as identity primary key,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  content text not null
    check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_classroom_created_idx
  on public.messages (classroom_id, created_at, id);

alter table public.messages enable row level security;

-- ============================================================
-- Row Level Security policies
-- ============================================================

-- Profiles: signed-in users can view profiles; users can edit only their own
-- name, bio, and avatar (column grants below enforce this as well).
create policy "Authenticated users can view profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Classrooms: visible to members; only an owner can create, edit, or delete one.
-- The owner_id check keeps INSERT ... RETURNING working before the AFTER INSERT
-- trigger has added the owner's membership row.
create policy "Members can view their classrooms"
  on public.classrooms for select
  to authenticated
  using (public.is_classroom_member(id) or owner_id = (select auth.uid()));

create policy "Users can create classrooms they own"
  on public.classrooms for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners can update their classrooms"
  on public.classrooms for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can delete their classrooms"
  on public.classrooms for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- Classroom members: classroom members can see the roster. Members can remove
-- only themselves, only when they are not the owner. Inserts happen through the
-- owner trigger and the join_classroom RPC.
create policy "Members can view classroom rosters"
  on public.classroom_members for select
  to authenticated
  using (public.is_classroom_member(classroom_id));

create policy "Members can leave a classroom"
  on public.classroom_members for delete
  to authenticated
  using (user_id = (select auth.uid()) and role = 'member');

-- Messages: readable by classroom members; send only as yourself; authors and
-- classroom owners can delete messages.
create policy "Members can read classroom messages"
  on public.messages for select
  to authenticated
  using (public.is_classroom_member(classroom_id));

create policy "Members can send classroom messages"
  on public.messages for insert
  to authenticated
  with check (
    public.is_classroom_member(classroom_id)
    and author_id = (select auth.uid())
  );

create policy "Authors and owners can delete messages"
  on public.messages for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_classroom_owner(classroom_id)
  );

-- ============================================================
-- Privileges (least privilege on top of Supabase's default grants)
-- ============================================================

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, bio, avatar_url) on public.profiles to authenticated;

revoke all on public.classrooms from anon, authenticated;
grant select, insert, update, delete on public.classrooms to authenticated;

revoke all on public.classroom_members from anon, authenticated;
grant select, delete on public.classroom_members to authenticated;

revoke all on public.messages from anon, authenticated;
grant select, insert, delete on public.messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.protect_profile_identity() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.add_classroom_owner() from public, anon, authenticated;

revoke all on function public.is_classroom_member(uuid) from public, anon;
revoke all on function public.is_classroom_owner(uuid) from public, anon;
revoke all on function public.join_classroom(text) from public, anon;

grant execute on function public.is_classroom_member(uuid) to authenticated, service_role;
grant execute on function public.is_classroom_owner(uuid) to authenticated, service_role;
grant execute on function public.join_classroom(text) to authenticated, service_role;

-- ============================================================
-- Realtime
-- ============================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.messages';
  else
    execute 'create publication supabase_realtime for table public.messages';
  end if;
exception
  when duplicate_object then null;
end;
$$;

-- ============================================================
-- Avatar storage
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can update their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
