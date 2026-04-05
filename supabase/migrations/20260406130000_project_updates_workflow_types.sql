-- Workflow update categories: general | risk_blocker | next_ahead
update public.project_updates
set type = 'risk_blocker'
where type in ('risk', 'issue', 'blocker');

update public.project_updates
set type = 'next_ahead'
where type in ('look_ahead');

update public.project_updates
set type = 'general'
where type in ('achievement', 'progress', 'decision', 'general');

update public.project_updates
set type = 'general'
where type not in ('general', 'risk_blocker', 'next_ahead');

alter table public.project_updates
  drop constraint if exists project_updates_type_check;

alter table public.project_updates
  add constraint project_updates_type_check
  check ("type" in ('general', 'risk_blocker', 'next_ahead'));
