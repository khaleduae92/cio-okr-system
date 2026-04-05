-- OKR multi-select references (static ids until OKR entities exist) + north star flag.
alter table public.projects
  add column if not exists linked_okr_ids jsonb not null default '[]'::jsonb;

alter table public.projects
  add column if not exists north_star_alignment text;

alter table public.projects
  drop constraint if exists projects_north_star_alignment_check;

alter table public.projects
  add constraint projects_north_star_alignment_check
  check (
    north_star_alignment is null
    or north_star_alignment in ('yes', 'no')
  );
