-- Executive portfolio registry (distinct from project `delivery_portfolio` string; link by name match for rollups until FKs exist).
create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner text,
  status text not null default 'Active',
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolios_name_unique unique (name)
);

create index if not exists portfolios_status_idx on public.portfolios (status);
create index if not exists portfolios_created_at_idx on public.portfolios (created_at desc);

alter table public.portfolios enable row level security;

drop policy if exists "portfolios_select_anon" on public.portfolios;
drop policy if exists "portfolios_insert_anon" on public.portfolios;
drop policy if exists "portfolios_update_anon" on public.portfolios;
drop policy if exists "portfolios_delete_anon" on public.portfolios;

create policy "portfolios_select_anon"
  on public.portfolios for select
  to anon
  using (true);

create policy "portfolios_insert_anon"
  on public.portfolios for insert
  to anon
  with check (true);

create policy "portfolios_update_anon"
  on public.portfolios for update
  to anon
  using (true)
  with check (true);

create policy "portfolios_delete_anon"
  on public.portfolios for delete
  to anon
  using (true);
