-- Progress snapshots + manager notes + executive update types.

alter table public.projects
  add column if not exists manager_notes text;

create table if not exists public.project_progress_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  progress integer not null,
  recorded_at timestamptz not null default now(),
  constraint project_progress_history_progress_range check (progress >= 0 and progress <= 100)
);

create index if not exists project_progress_history_project_recorded_idx
  on public.project_progress_history (project_id, recorded_at desc);

alter table public.project_progress_history enable row level security;

drop policy if exists "project_progress_history_select_anon" on public.project_progress_history;
drop policy if exists "project_progress_history_insert_anon" on public.project_progress_history;

create policy "project_progress_history_select_anon"
  on public.project_progress_history for select
  to anon
  using (true);

create policy "project_progress_history_insert_anon"
  on public.project_progress_history for insert
  to anon
  with check (true);

-- Snapshot on create and whenever progress changes.
create or replace function public.projects_record_progress_history ()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_progress_history (project_id, progress)
    values (new.id, least(100, greatest(0, coalesce(new.progress, 0))));
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.progress is distinct from old.progress) then
    insert into public.project_progress_history (project_id, progress)
    values (new.id, least(100, greatest(0, coalesce(new.progress, 0))));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_projects_record_progress_history on public.projects;

create trigger trg_projects_record_progress_history
  after insert or update of progress on public.projects
  for each row
  execute procedure public.projects_record_progress_history ();

-- One baseline row per existing project (only if none yet).
insert into public.project_progress_history (project_id, progress, recorded_at)
select p.id, least(100, greatest(0, coalesce(p.progress, 0))), coalesce(p.created_at, now())
from public.projects p
where not exists (
  select 1 from public.project_progress_history h where h.project_id = p.id
);

-- Executive-friendly update categories (keep legacy values).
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
      'general',
      'progress',
      'blocker',
      'decision'
    )
  );
