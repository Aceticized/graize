-- Personal productivity tools: calendar events/tasks, alarms, and markdown notes.
-- Every row is private to its owner.

-- ============================================================
-- Calendar events and tasks
-- ============================================================

create table public.calendar_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('event', 'task')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  -- For events this is the start; for tasks it is the due date/time.
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  completed boolean not null default false,
  color text not null default 'lime'
    check (color in ('lime', 'clay', 'sky', 'violet', 'amber')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_items_ends_after_start
    check (ends_at is null or ends_at > starts_at),
  constraint calendar_items_task_shape
    check (kind = 'event' or (ends_at is null and all_day = false)),
  constraint calendar_items_event_not_completed
    check (kind = 'task' or completed = false)
);

create index calendar_items_user_starts_idx
  on public.calendar_items (user_id, starts_at);

alter table public.calendar_items enable row level security;

create trigger calendar_items_set_updated_at
  before update on public.calendar_items
  for each row
  execute function public.set_updated_at();

create policy "Users can view their calendar items"
  on public.calendar_items for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their calendar items"
  on public.calendar_items for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their calendar items"
  on public.calendar_items for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their calendar items"
  on public.calendar_items for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.calendar_items from anon, authenticated;
grant select, insert, update, delete on public.calendar_items to authenticated;

-- ============================================================
-- Alarms (daily alarms, stored as local hour/minute on the owner's device)
-- ============================================================

create table public.alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 80),
  hour smallint not null check (hour between 0 and 23),
  minute smallint not null check (minute between 0 and 59),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index alarms_user_time_idx on public.alarms (user_id, hour, minute);

alter table public.alarms enable row level security;

create policy "Users can view their alarms"
  on public.alarms for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their alarms"
  on public.alarms for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their alarms"
  on public.alarms for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their alarms"
  on public.alarms for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.alarms from anon, authenticated;
grant select, insert, update, delete on public.alarms to authenticated;

-- ============================================================
-- Markdown notes
-- ============================================================

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Untitled note'
    check (char_length(btrim(title)) between 1 and 120),
  content text not null default ''
    check (char_length(content) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notes_user_updated_idx on public.notes (user_id, updated_at desc);

alter table public.notes enable row level security;

create trigger notes_set_updated_at
  before update on public.notes
  for each row
  execute function public.set_updated_at();

create policy "Users can view their notes"
  on public.notes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their notes"
  on public.notes for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their notes"
  on public.notes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their notes"
  on public.notes for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.notes from anon, authenticated;
grant select, insert, update, delete on public.notes to authenticated;
