-- Project updates + denormalized last activity on projects.
alter table public.projects
  add column if not exists last_update text;

alter table public.projects
  add column if not exists last_update_at timestamptz;

create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text,
  message text,
  author_name text,
  author_role text,
  created_at timestamptz not null default now()
);

create index if not exists project_updates_project_created_idx
  on public.project_updates (project_id, created_at desc);

alter table public.project_updates enable row level security;

drop policy if exists "project_updates_select_anon" on public.project_updates;
drop policy if exists "project_updates_insert_anon" on public.project_updates;

create policy "project_updates_select_anon"
  on public.project_updates for select
  to anon
  using (true);

create policy "project_updates_insert_anon"
  on public.project_updates for insert
  to anon
  with check (true);

-- Keep projects.last_update / last_update_at in sync when a row is added.
create or replace function public.project_updates_set_parent_last ()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.projects
  set
    last_update = new.message,
    last_update_at = now()
  where id = new.project_id;
  return new;
end;
$$;

drop trigger if exists trg_project_updates_set_parent_last on public.project_updates;

create trigger trg_project_updates_set_parent_last
  after insert on public.project_updates
  for each row
  execute procedure public.project_updates_set_parent_last ();
