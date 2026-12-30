-- Replace central classroom group chat with private one-to-one conversations
-- between accounts that share at least one classroom.

do $$
begin
  if to_regclass('public.messages') is not null then
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
      begin
        execute 'alter publication supabase_realtime drop table public.messages';
      exception when others then null;
      end;
    end if;
    execute 'drop table public.messages cascade';
  end if;
end;
$$;

-- ============================================================
-- Tables
-- ============================================================

-- user_a / user_b are stored in canonical order (user_a < user_b) so a pair
-- of accounts can only ever have one conversation.
create table public.direct_conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint direct_conversations_canonical_pair check (user_a < user_b),
  constraint direct_conversations_unique_pair unique (user_a, user_b)
);

create index direct_conversations_user_a_idx on public.direct_conversations (user_a);
create index direct_conversations_user_b_idx on public.direct_conversations (user_b);

alter table public.direct_conversations enable row level security;

create table public.direct_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.direct_conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  content text not null
    check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index direct_messages_conversation_created_idx
  on public.direct_messages (conversation_id, created_at, id);

alter table public.direct_messages enable row level security;

-- ============================================================
-- Functions
-- ============================================================

create or replace function public.is_conversation_participant(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.direct_conversations c
    where c.id = target_conversation_id
      and (select auth.uid()) in (c.user_a, c.user_b)
  );
$$;

create or replace function public.touch_direct_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.direct_conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger on_direct_message_created
  after insert on public.direct_messages
  for each row
  execute function public.touch_direct_conversation();

-- Starts (or reopens) a private conversation, but only between accounts that
-- currently share a classroom. Previous messages stay even if the shared
-- classroom later goes away.
create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to send messages.' using errcode = '42501';
  end if;

  if p_other_user_id is null or p_other_user_id = v_user_id then
    raise exception 'Choose someone else to message.' using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_other_user_id) then
    raise exception 'That person could not be found.' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.classroom_members mine
    join public.classroom_members theirs
      on theirs.classroom_id = mine.classroom_id
    where mine.user_id = v_user_id
      and theirs.user_id = p_other_user_id
  ) then
    raise exception 'You can only message people who share a classroom with you.'
      using errcode = '42501';
  end if;

  v_a := least(v_user_id, p_other_user_id);
  v_b := greatest(v_user_id, p_other_user_id);

  insert into public.direct_conversations (user_a, user_b)
  values (v_a, v_b)
  on conflict (user_a, user_b) do update set user_a = excluded.user_a
  returning id into v_id;

  return v_id;
end;
$$;

-- Distinct classmates (people who share at least one classroom) with the
-- number of shared classrooms. Used to start new private conversations.
create or replace function public.list_classmates()
returns table (
  id uuid,
  username text,
  name text,
  avatar_url text,
  shared_classrooms integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.username,
    p.name,
    p.avatar_url,
    count(distinct mine.classroom_id)::int as shared_classrooms
  from public.classroom_members mine
  join public.classroom_members theirs
    on theirs.classroom_id = mine.classroom_id
   and theirs.user_id <> mine.user_id
  join public.profiles p on p.id = theirs.user_id
  where mine.user_id = (select auth.uid())
  group by p.id, p.username, p.name, p.avatar_url
  order by p.name asc;
$$;

-- Inbox rows for the signed-in user: the other participant and a preview of
-- the latest message.
create or replace function public.list_direct_conversations()
returns table (
  conversation_id uuid,
  other_user_id uuid,
  other_username text,
  other_name text,
  other_avatar_url text,
  last_message text,
  last_message_at timestamptz,
  last_message_sender_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id as conversation_id,
    p.id as other_user_id,
    p.username as other_username,
    p.name as other_name,
    p.avatar_url as other_avatar_url,
    lm.content as last_message,
    lm.created_at as last_message_at,
    lm.sender_id as last_message_sender_id
  from public.direct_conversations c
  join public.profiles p
    on p.id = case
      when c.user_a = (select auth.uid()) then c.user_b
      else c.user_a
    end
  left join lateral (
    select m.content, m.created_at, m.sender_id
    from public.direct_messages m
    where m.conversation_id = c.id
    order by m.created_at desc, m.id desc
    limit 1
  ) lm on true
  where (select auth.uid()) is not null
    and (c.user_a = (select auth.uid()) or c.user_b = (select auth.uid()))
  order by coalesce(lm.created_at, c.created_at) desc;
$$;

-- ============================================================
-- Row Level Security
-- ============================================================

create policy "Participants can view their conversations"
  on public.direct_conversations for select
  to authenticated
  using (user_a = (select auth.uid()) or user_b = (select auth.uid()));

create policy "Participants can read direct messages"
  on public.direct_messages for select
  to authenticated
  using (public.is_conversation_participant(conversation_id));

create policy "Participants can send direct messages as themselves"
  on public.direct_messages for insert
  to authenticated
  with check (
    public.is_conversation_participant(conversation_id)
    and sender_id = (select auth.uid())
  );

create policy "Senders can delete their direct messages"
  on public.direct_messages for delete
  to authenticated
  using (sender_id = (select auth.uid()));

-- ============================================================
-- Privileges
-- ============================================================

revoke all on public.direct_conversations from anon, authenticated;
grant select on public.direct_conversations to authenticated;

revoke all on public.direct_messages from anon, authenticated;
grant select, insert, delete on public.direct_messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.is_conversation_participant(uuid) from public, anon;
revoke all on function public.touch_direct_conversation() from public, anon, authenticated;
revoke all on function public.get_or_create_direct_conversation(uuid) from public, anon;
revoke all on function public.list_classmates() from public, anon;
revoke all on function public.list_direct_conversations() from public, anon;

grant execute on function public.is_conversation_participant(uuid) to authenticated, service_role;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated, service_role;
grant execute on function public.list_classmates() to authenticated, service_role;
grant execute on function public.list_direct_conversations() to authenticated, service_role;

-- ============================================================
-- Realtime
-- ============================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.direct_messages';
  else
    execute 'create publication supabase_realtime for table public.direct_messages';
  end if;
exception
  when duplicate_object then null;
end;
$$;
