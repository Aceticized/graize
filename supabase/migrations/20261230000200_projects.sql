-- Block-built AI agent projects.
-- A project belongs to one profile, holds 1–6 agents ("sprites"), and each
-- agent's scripts are a validated JSON array of Scratch-style blocks.
-- Drafts are private to the owner; published projects are readable by any
-- signed-in user (for the Published projects section on profiles).

-- ============================================================
-- Tables
-- ============================================================

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null
    check (char_length(btrim(title)) between 2 and 80),
  description text not null default ''
    check (char_length(description) <= 400),
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_published_at_matches
    check ((published and published_at is not null) or (not published and published_at is null))
);

create index projects_owner_updated_idx
  on public.projects (owner_id, updated_at desc);

create index projects_published_idx
  on public.projects (published, updated_at desc)
  where published = true;

alter table public.projects enable row level security;

create trigger projects_set_updated_at
  before update on public.projects
  for each row
  execute function public.set_updated_at();

create table public.project_agents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null
    check (char_length(btrim(name)) between 1 and 40),
  mascot text not null default 'pip'
    check (mascot in ('pip', 'kitty', 'froggy', 'bot', 'bear', 'fox')),
  -- Validated in the app (`validateAgentScripts`) and stored as an array of
  -- Start when hats, one Stop when hat, actions, C-blocks, and conditions.
  scripts jsonb not null default '[]'::jsonb
    check (jsonb_typeof(scripts) = 'array'),
  sort_order smallint not null default 0
    check (sort_order between 0 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index project_agents_project_sort_idx
  on public.project_agents (project_id, sort_order, created_at);

alter table public.project_agents enable row level security;

create trigger project_agents_set_updated_at
  before update on public.project_agents
  for each row
  execute function public.set_updated_at();

-- ============================================================
-- Access helpers
-- ============================================================

create or replace function public.owns_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and p.owner_id = (select auth.uid())
  );
$$;

create or replace function public.can_view_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and (p.owner_id = (select auth.uid()) or p.published)
  );
$$;

-- ============================================================
-- Row Level Security
-- ============================================================

-- Projects: owners always see their drafts; published projects are visible to
-- every signed-in user. Only the owner can create, edit, publish, or delete.
create policy "Owners and viewers can read projects"
  on public.projects for select
  to authenticated
  using (owner_id = (select auth.uid()) or published);

create policy "Users can create their own projects"
  on public.projects for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners can update their projects"
  on public.projects for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can delete their projects"
  on public.projects for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- Agents: readable whenever their project is visible; writable only by the
-- owner of the parent project.
create policy "Viewers can read agents of visible projects"
  on public.project_agents for select
  to authenticated
  using (public.can_view_project(project_id));

create policy "Owners can add agents to their projects"
  on public.project_agents for insert
  to authenticated
  with check (public.owns_project(project_id));

create policy "Owners can update agents in their projects"
  on public.project_agents for update
  to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

create policy "Owners can delete agents in their projects"
  on public.project_agents for delete
  to authenticated
  using (public.owns_project(project_id));

-- ============================================================
-- Privileges
-- ============================================================

revoke all on public.projects from anon, authenticated;
grant select, insert, update, delete on public.projects to authenticated;

revoke all on public.project_agents from anon, authenticated;
grant select, insert, update, delete on public.project_agents to authenticated;

revoke all on function public.owns_project(uuid) from public, anon;
revoke all on function public.can_view_project(uuid) from public, anon;

grant execute on function public.owns_project(uuid) to authenticated, service_role;
grant execute on function public.can_view_project(uuid) to authenticated, service_role;
