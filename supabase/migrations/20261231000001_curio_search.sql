-- CurioSearch (Tavily-backed research tool) per-user API key storage.
-- Owner-only RLS mirrors user_ai_settings; the key is only ever sent to the
-- server-side CurioSearch client.

create table public.user_curio_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  tavily_api_key text not null
    check (char_length(btrim(tavily_api_key)) between 20 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_curio_settings enable row level security;

create trigger user_curio_settings_set_updated_at
  before update on public.user_curio_settings
  for each row
  execute function public.set_updated_at();

create policy "Users can view their own CurioSearch settings"
  on public.user_curio_settings for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own CurioSearch settings"
  on public.user_curio_settings for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own CurioSearch settings"
  on public.user_curio_settings for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can delete their own CurioSearch settings"
  on public.user_curio_settings for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_curio_settings from anon, authenticated;
grant select, insert, update, delete on public.user_curio_settings to authenticated;
