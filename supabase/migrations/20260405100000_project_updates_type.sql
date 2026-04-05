-- Structured update categories for portfolio tracking.
alter table public.project_updates
  add column if not exists "type" text not null default 'general';

alter table public.project_updates
  alter column "type" set default 'general';

alter table public.project_updates
  drop constraint if exists project_updates_type_check;

alter table public.project_updates
  add constraint project_updates_type_check
  check (
    "type" in (
      'achievement',
      'risk',
      'issue',
      'look_ahead',
      'general'
    )
  );
