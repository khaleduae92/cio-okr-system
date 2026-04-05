-- Progress history: optional note per snapshot; app inserts on each explicit update.
-- Remove automatic history row on projects.progress UPDATE (avoids duplicates and allows same-% saves).

alter table public.project_progress_history
  add column if not exists note text;

create or replace function public.projects_record_progress_history ()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_progress_history (project_id, progress, note)
    values (
      new.id,
      least(100, greatest(0, coalesce(new.progress, 0))),
      null
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_projects_record_progress_history on public.projects;

create trigger trg_projects_record_progress_history
  after insert on public.projects
  for each row
  execute procedure public.projects_record_progress_history ();

-- Latest + previous progress per project (for portfolio deltas).
create or replace function public.portfolio_progress_latest_pair (p_ids uuid[])
returns table (
  project_id uuid,
  latest_progress integer,
  prev_progress integer
)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      h.project_id,
      h.progress,
      row_number() over (
        partition by h.project_id
        order by h.recorded_at desc
      ) as rn
    from public.project_progress_history h
    where h.project_id = any (p_ids)
  ),
  agg as (
    select
      r.project_id,
      max(r.progress) filter (where r.rn = 1) as latest_progress,
      max(r.progress) filter (where r.rn = 2) as prev_progress
    from ranked r
    where r.rn <= 2
    group by r.project_id
  )
  select a.project_id, a.latest_progress, a.prev_progress
  from agg a;
$$;

grant execute on function public.portfolio_progress_latest_pair (uuid[]) to anon;
grant execute on function public.portfolio_progress_latest_pair (uuid[]) to authenticated;
