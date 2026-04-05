-- Run in Supabase SQL Editor or via CLI migration apply.
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  business_unit text,
  delivery_portfolio text,
  owner text,
  stage text not null default 'Idea',
  budget numeric not null default 0,
  start_date date,
  target_end_date date,
  status text,
  priority text,
  progress integer not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  constraint projects_progress_range check (
    progress >= 0
    and progress <= 100
  )
);

create index if not exists projects_created_at_idx on public.projects (created_at desc);

alter table public.projects enable row level security;

drop policy if exists "projects_select_anon" on public.projects;
drop policy if exists "projects_insert_anon" on public.projects;
drop policy if exists "projects_update_anon" on public.projects;

create policy "projects_select_anon"
  on public.projects for select
  to anon
  using (true);

create policy "projects_insert_anon"
  on public.projects for insert
  to anon
  with check (true);

create policy "projects_update_anon"
  on public.projects for update
  to anon
  using (true)
  with check (true);

-- If you use the authenticated role later, add similar policies for authenticated.
