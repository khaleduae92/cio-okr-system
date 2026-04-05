-- Distinguish automated activity log entries from manual updates.
alter table public.project_updates
  add column if not exists source text not null default 'user';

alter table public.project_updates
  drop constraint if exists project_updates_source_check;

alter table public.project_updates
  add constraint project_updates_source_check
  check (source in ('user', 'system'));
