-- Real AI agents: per-user DeepSeek key, trigger parsing state, project group
-- chats, run history, persistent countdown timers, and stopwatches.

-- ============================================================
-- Per-user AI settings (DeepSeek API key)
-- ============================================================

create table public.user_ai_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  deepseek_api_key text not null
    check (char_length(btrim(deepseek_api_key)) between 20 and 300),
  model text not null default 'deepseek-flash'
    check (char_length(btrim(model)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_ai_settings enable row level security;

create trigger user_ai_settings_set_updated_at
  before update on public.user_ai_settings
  for each row
  execute function public.set_updated_at();

create policy "Users can view their own AI settings"
  on public.user_ai_settings for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own AI settings"
  on public.user_ai_settings for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own AI settings"
  on public.user_ai_settings for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their own AI settings"
  on public.user_ai_settings for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_ai_settings from anon, authenticated;
grant select, insert, update, delete on public.user_ai_settings to authenticated;

-- ============================================================
-- Trigger parse cache + runtime cursors on agents
-- ============================================================

alter table public.project_agents
  add column trigger_specs jsonb not null default '{}'::jsonb
    check (jsonb_typeof(trigger_specs) = 'object'),
  add column trigger_state jsonb not null default '{}'::jsonb
    check (jsonb_typeof(trigger_state) = 'object');

-- ============================================================
-- Project group chat (owner + all agents of a project)
-- ============================================================

create table public.project_chat_messages (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  sender_kind text not null check (sender_kind in ('owner', 'agent')),
  -- Set for agent messages; kept null for owner messages.
  agent_id uuid references public.project_agents (id) on delete set null,
  sender_name text not null
    check (char_length(btrim(sender_name)) between 1 and 80),
  content text not null
    check (char_length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now(),
  -- Agent messages store their id while the agent exists. If an agent is later
  -- removed from the project, ON DELETE SET NULL keeps its old messages (the
  -- denormalized sender_name) visible in the chat history.
  constraint project_chat_sender_shape check (
    (sender_kind = 'owner' and agent_id is null)
    or sender_kind = 'agent'
  )
);

create index project_chat_messages_project_created_idx
  on public.project_chat_messages (project_id, created_at, id);

alter table public.project_chat_messages enable row level security;

create policy "Project owners can read their project chat"
  on public.project_chat_messages for select
  to authenticated
  using (public.owns_project(project_id));

create policy "Project owners can add messages to their project chat"
  on public.project_chat_messages for insert
  to authenticated
  with check (
    public.owns_project(project_id)
    and (
      (sender_kind = 'owner' and agent_id is null)
      or (
        sender_kind = 'agent'
        and agent_id is not null
        and exists (
          select 1
          from public.project_agents pa
          where pa.id = agent_id
            and pa.project_id = project_chat_messages.project_id
        )
      )
    )
  );

create policy "Project owners can delete messages in their project chat"
  on public.project_chat_messages for delete
  to authenticated
  using (public.owns_project(project_id));

revoke all on public.project_chat_messages from anon, authenticated;
grant select, insert, delete on public.project_chat_messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ============================================================
-- Agent run history
-- ============================================================

create table public.project_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  agent_id uuid references public.project_agents (id) on delete set null,
  agent_name text not null check (char_length(btrim(agent_name)) between 1 and 80),
  trigger_script_id text,
  trigger_text text not null default '',
  trigger_kind text not null default 'manual',
  goal text not null default '',
  goal_reached boolean not null default false,
  summary text not null default '',
  mode text not null default 'manual' check (mode in ('manual', 'trigger')),
  events jsonb not null default '[]'::jsonb
    check (jsonb_typeof(events) = 'array'),
  tool_calls integer not null default 0 check (tool_calls >= 0),
  created_at timestamptz not null default now()
);

create index project_runs_project_created_idx
  on public.project_runs (project_id, created_at desc);

alter table public.project_runs enable row level security;

create policy "Project owners can read their project runs"
  on public.project_runs for select
  to authenticated
  using (public.owns_project(project_id));

create policy "Project owners can record project runs"
  on public.project_runs for insert
  to authenticated
  with check (public.owns_project(project_id));

create policy "Project owners can delete project runs"
  on public.project_runs for delete
  to authenticated
  using (public.owns_project(project_id));

revoke all on public.project_runs from anon, authenticated;
grant select, insert, delete on public.project_runs to authenticated;

-- ============================================================
-- Persistent countdown timers (agent + Time tool)
-- ============================================================

create table public.countdown_timers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default 'Timer'
    check (char_length(btrim(label)) between 1 and 80),
  duration_seconds integer not null
    check (duration_seconds between 1 and 86400),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  agent_id uuid references public.project_agents (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint countdown_timers_ends_after_start check (ends_at > started_at)
);

create index countdown_timers_user_ends_idx
  on public.countdown_timers (user_id, ends_at);

alter table public.countdown_timers enable row level security;

create policy "Users can view their timers"
  on public.countdown_timers for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their timers"
  on public.countdown_timers for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can delete their timers"
  on public.countdown_timers for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.countdown_timers from anon, authenticated;
grant select, insert, delete on public.countdown_timers to authenticated;

-- ============================================================
-- Persistent stopwatches (agent + Time tool)
-- ============================================================

create table public.stopwatches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default 'Stopwatch'
    check (char_length(btrim(label)) between 1 and 80),
  running boolean not null default false,
  started_at timestamptz,
  accumulated_ms bigint not null default 0
    check (accumulated_ms >= 0),
  agent_id uuid references public.project_agents (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stopwatches_running_shape check (
    (running and started_at is not null) or (not running)
  )
);

create index stopwatches_user_updated_idx
  on public.stopwatches (user_id, updated_at desc);

alter table public.stopwatches enable row level security;

create trigger stopwatches_set_updated_at
  before update on public.stopwatches
  for each row
  execute function public.set_updated_at();

create policy "Users can view their stopwatches"
  on public.stopwatches for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their stopwatches"
  on public.stopwatches for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their stopwatches"
  on public.stopwatches for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their stopwatches"
  on public.stopwatches for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.stopwatches from anon, authenticated;
grant select, insert, update, delete on public.stopwatches to authenticated;

-- ============================================================
-- Realtime for hosted project group chats
-- ============================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.project_chat_messages';
    exception when duplicate_object then null;
    end;
  else
    execute 'create publication supabase_realtime for table public.project_chat_messages';
  end if;
end;
$$;
