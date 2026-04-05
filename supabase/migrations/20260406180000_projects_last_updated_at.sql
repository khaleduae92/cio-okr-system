-- Canonical "last activity" timestamp for executive views (status, progress, or any project update).
alter table public.projects
  add column if not exists last_updated_at timestamptz;

update public.projects p
set last_updated_at = greatest(
  coalesce(p.created_at, now()),
  coalesce(p.last_update_at, to_timestamp(0))
)
where p.last_updated_at is null;

alter table public.projects
  alter column last_updated_at set default now();

alter table public.projects
  alter column last_updated_at set not null;

-- Bump last_updated_at when status or progress changes (other field edits leave it unchanged).
create or replace function public.projects_touch_last_updated ()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.last_updated_at is null then
      new.last_updated_at := coalesce(new.created_at, now());
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.progress is distinct from old.progress then
      new.last_updated_at := now();
    end if;
    return new;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_projects_touch_last_updated on public.projects;

create trigger trg_projects_touch_last_updated
  before insert or update on public.projects
  for each row
  execute procedure public.projects_touch_last_updated ();

-- When project_updates change, keep last_update* and align last_updated_at to latest activity in the feed.
create or replace function public.project_updates_refresh_parent_last (p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mx timestamptz;
begin
  select max(pu.created_at) into mx
  from public.project_updates pu
  where pu.project_id = p_project_id;

  if mx is not null then
    update public.projects p
    set
      last_update = lu.message,
      last_update_at = lu.created_at,
      last_updated_at = mx
    from (
      select message, created_at
      from public.project_updates
      where project_id = p_project_id
      order by created_at desc
      limit 1
    ) lu
    where p.id = p_project_id;
  else
    update public.projects p
    set
      last_update = null,
      last_update_at = null
    where p.id = p_project_id
      and not exists (
        select 1 from public.project_updates pu where pu.project_id = p_project_id
      );
  end if;
end;
$$;
