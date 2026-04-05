-- Registry OKRs with weighted project contributions for roll-up progress.
create table if not exists public.okrs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  period text not null default '',
  owner text not null default '',
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists okrs_created_at_idx on public.okrs (created_at desc);

create table if not exists public.okr_project_links (
  okr_id uuid not null references public.okrs (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  weight numeric not null,
  primary key (okr_id, project_id),
  constraint okr_project_links_weight_range check (
    weight >= 0::numeric
    and weight <= 100::numeric
  )
);

create index if not exists okr_project_links_project_id_idx on public.okr_project_links (project_id);

alter table public.okrs enable row level security;
alter table public.okr_project_links enable row level security;

drop policy if exists "okrs_select_anon" on public.okrs;
drop policy if exists "okrs_insert_anon" on public.okrs;
drop policy if exists "okrs_update_anon" on public.okrs;
drop policy if exists "okrs_delete_anon" on public.okrs;

create policy "okrs_select_anon" on public.okrs for select to anon using (true);
create policy "okrs_insert_anon" on public.okrs for insert to anon with check (true);
create policy "okrs_update_anon" on public.okrs for update to anon using (true) with check (true);
create policy "okrs_delete_anon" on public.okrs for delete to anon using (true);

drop policy if exists "okr_project_links_select_anon" on public.okr_project_links;
drop policy if exists "okr_project_links_insert_anon" on public.okr_project_links;
drop policy if exists "okr_project_links_update_anon" on public.okr_project_links;
drop policy if exists "okr_project_links_delete_anon" on public.okr_project_links;

create policy "okr_project_links_select_anon" on public.okr_project_links for select to anon using (true);
create policy "okr_project_links_insert_anon" on public.okr_project_links for insert to anon with check (true);
create policy "okr_project_links_update_anon" on public.okr_project_links for update to anon using (true) with check (true);
create policy "okr_project_links_delete_anon" on public.okr_project_links for delete to anon using (true);
