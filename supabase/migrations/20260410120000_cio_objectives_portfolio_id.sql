-- Link CIO objectives to portfolio registry; director ownership aligns with portfolio.owner.

alter table public.cio_objectives
  add column if not exists portfolio_id uuid references public.portfolios (id) on delete set null;

create index if not exists cio_objectives_portfolio_id_idx on public.cio_objectives (portfolio_id);
