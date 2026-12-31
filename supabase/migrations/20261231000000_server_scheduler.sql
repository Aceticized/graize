-- Server-side scheduler support: per-user timezone preferences and durable
-- server-generated notifications (alarm rings, timer completions). Automatic
-- agent triggers now run from the Node server process without needing a browser
-- tab open.

-- ============================================================
-- Per-user preferences (timezone used by the background scheduler)
-- ============================================================

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  time_zone text not null default 'UTC'
    check (char_length(btrim(time_zone)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row
  execute function public.set_updated_at();

create policy "Users can view their own preferences"
  on public.user_preferences for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own preferences"
  on public.user_preferences for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own preferences"
  on public.user_preferences for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their own preferences"
  on public.user_preferences for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_preferences from anon, authenticated;
grant select, insert, update, delete on public.user_preferences to authenticated;

-- ============================================================
-- Durable server notifications (clock rings now, more kinds later)
-- ============================================================

create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null
    check (char_length(btrim(kind)) between 1 and 60),
  title text not null
    check (char_length(btrim(title)) between 1 and 120),
  body text not null default ''
    check (char_length(body) <= 500),
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object'),
  dedupe_key text not null
    check (char_length(btrim(dedupe_key)) between 1 and 200),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedupe_key)
);

create index user_notifications_user_created_idx
  on public.user_notifications (user_id, created_at desc);

create index user_notifications_user_unread_idx
  on public.user_notifications (user_id, created_at)
  where read_at is null;

alter table public.user_notifications enable row level security;

create policy "Users can view their own notifications"
  on public.user_notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can update their own notifications"
  on public.user_notifications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their own notifications"
  on public.user_notifications for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Users cannot create notifications directly; the server scheduler inserts
-- them using privileged access. Clients can read and mark them as read.
revoke all on public.user_notifications from anon, authenticated;
grant select, delete on public.user_notifications to authenticated;
grant update (read_at) on public.user_notifications to authenticated;
