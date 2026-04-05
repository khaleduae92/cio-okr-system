-- Portfolio items: Project vs BAU, and OKR link flag for executive filters/display.
alter table public.projects
  add column if not exists item_type text not null default 'Project';

alter table public.projects
  add column if not exists okr_linked boolean not null default false;

alter table public.projects
  drop constraint if exists projects_item_type_check;

alter table public.projects
  add constraint projects_item_type_check
  check (item_type in ('Project', 'BAU'));
