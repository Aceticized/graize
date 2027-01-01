-- Social features for published agent projects:
-- likes, comments, private stars/bookmarks, and the data needed to show
-- starred projects only on the signed-in owner's own profile.

-- ============================================================
-- Tables
-- ============================================================

create table public.project_likes (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_likes_project_idx on public.project_likes (project_id);
create index project_likes_user_idx on public.project_likes (user_id);

alter table public.project_likes enable row level security;

create table public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  content text not null
    check (char_length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index project_comments_project_created_idx
  on public.project_comments (project_id, created_at, id);

alter table public.project_comments enable row level security;

-- Stars are private bookmarks: a user can only ever read their own rows.
create table public.project_stars (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_stars_user_created_idx
  on public.project_stars (user_id, created_at desc);

alter table public.project_stars enable row level security;

-- ============================================================
-- Access helpers
-- ============================================================

create or replace function public.can_react_to_project(target_project_id uuid)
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
      and p.published = true
      and p.owner_id <> (select auth.uid())
  );
$$;

-- ============================================================
-- Row Level Security
-- ============================================================

create policy "Viewers can read likes on visible projects"
  on public.project_likes for select
  to authenticated
  using (public.can_view_project(project_id));

create policy "Users can like other users' published projects"
  on public.project_likes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.can_react_to_project(project_id)
  );

create policy "Users can remove their own likes"
  on public.project_likes for delete
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Viewers can read comments on visible projects"
  on public.project_comments for select
  to authenticated
  using (public.can_view_project(project_id));

create policy "Users can comment on published projects"
  on public.project_comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.projects p
      where p.id = project_id
        and p.published = true
    )
  );

create policy "Comment authors and project owners can delete comments"
  on public.project_comments for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.owns_project(project_id)
  );

create policy "Users can read their own private stars"
  on public.project_stars for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can star other users' published projects"
  on public.project_stars for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.can_react_to_project(project_id)
  );

create policy "Users can remove their own stars"
  on public.project_stars for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================
-- Privileges
-- ============================================================

revoke all on public.project_likes from anon, authenticated;
grant select, insert, delete on public.project_likes to authenticated;

revoke all on public.project_comments from anon, authenticated;
grant select, insert, delete on public.project_comments to authenticated;

revoke all on public.project_stars from anon, authenticated;
grant select, insert, delete on public.project_stars to authenticated;

revoke all on function public.can_react_to_project(uuid) from public, anon;
grant execute on function public.can_react_to_project(uuid) to authenticated, service_role;
