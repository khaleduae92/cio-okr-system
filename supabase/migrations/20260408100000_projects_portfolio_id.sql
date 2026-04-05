-- Link projects to registry portfolios; keep delivery_portfolio denormalized for legacy views.
alter table public.projects
  add column if not exists portfolio_id uuid references public.portfolios (id) on delete set null;

create index if not exists projects_portfolio_id_idx on public.projects (portfolio_id);

-- Backfill FK where names match (case-insensitive, trimmed).
update public.projects p
set portfolio_id = pf.id
from public.portfolios pf
where p.portfolio_id is null
  and trim(p.delivery_portfolio) <> ''
  and lower(trim(p.delivery_portfolio)) = lower(trim(pf.name));
