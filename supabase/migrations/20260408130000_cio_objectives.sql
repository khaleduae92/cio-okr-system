-- CIO strategic objectives: parent of OKRs in the hierarchy CIO Objectives → OKRs → Projects.

create table if not exists public.cio_objectives (
  id uuid primary key default gen_random_uuid(),
  sequence int not null default 0,
  title text not null,
  owner text not null default '',
  status text not null default 'Active',
  year int not null default 2026,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cio_objectives_status_check check (
    status in ('Active', 'On Track', 'At Risk', 'Completed')
  )
);

create index if not exists cio_objectives_sequence_idx on public.cio_objectives (sequence asc);
create index if not exists cio_objectives_year_idx on public.cio_objectives (year desc);

alter table public.cio_objectives enable row level security;

drop policy if exists "cio_objectives_select_anon" on public.cio_objectives;
drop policy if exists "cio_objectives_insert_anon" on public.cio_objectives;
drop policy if exists "cio_objectives_update_anon" on public.cio_objectives;
drop policy if exists "cio_objectives_delete_anon" on public.cio_objectives;

create policy "cio_objectives_select_anon" on public.cio_objectives for select to anon using (true);
create policy "cio_objectives_insert_anon" on public.cio_objectives for insert to anon with check (true);
create policy "cio_objectives_update_anon" on public.cio_objectives for update to anon using (true) with check (true);
create policy "cio_objectives_delete_anon" on public.cio_objectives for delete to anon using (true);

-- Link OKRs to exactly one objective (restrict delete if OKRs still reference it).
alter table public.okrs
  add column if not exists objective_id uuid references public.cio_objectives (id) on delete restrict;

create index if not exists okrs_objective_id_idx on public.okrs (objective_id);

-- Seed six strategic objectives (stable UUIDs for predictable backfill).
insert into public.cio_objectives (id, sequence, title, owner, status, year)
values
  (
    'a0000001-0000-4000-8000-000000000001',
    1,
    'Leverage Digital to transform operations into new way of working',
    'CIO',
    'Active',
    2026
  ),
  (
    'a0000002-0000-4000-8000-000000000002',
    2,
    'Deliver operational efficiency at scale',
    'CIO',
    'Active',
    2026
  ),
  (
    'a0000003-0000-4000-8000-000000000003',
    3,
    'Establish a resilient and trusted digital ecosystem',
    'CIO',
    'Active',
    2026
  ),
  (
    'a0000004-0000-4000-8000-000000000004',
    4,
    'Institutionalize AI and Analytics for strategic decisions',
    'CIO',
    'Active',
    2026
  ),
  (
    'a0000005-0000-4000-8000-000000000005',
    5,
    'Build a future-ready workforce and innovation culture',
    'CIO',
    'Active',
    2026
  ),
  (
    'a0000006-0000-4000-8000-000000000006',
    6,
    'Transition services to fully cloud-native infrastructure',
    'CIO',
    'Active',
    2026
  )
on conflict (id) do nothing;

-- Assign existing OKRs to the first objective if unset (one-time migration).
update public.okrs
set objective_id = 'a0000001-0000-4000-8000-000000000001'
where objective_id is null;

alter table public.okrs
  alter column objective_id set not null;
