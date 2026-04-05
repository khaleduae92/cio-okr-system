-- Latest progress per project strictly before an instant (end-of-week / as-of views).
create or replace function public.portfolio_progress_as_of (
  p_ids uuid[],
  p_instant timestamptz
)
returns table (
  project_id uuid,
  progress integer
)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (h.project_id)
    h.project_id,
    least(100, greatest(0, h.progress))::integer as progress
  from public.project_progress_history h
  where h.project_id = any (p_ids)
    and h.recorded_at < p_instant
  order by h.project_id, h.recorded_at desc;
$$;

grant execute on function public.portfolio_progress_as_of (uuid[], timestamptz) to anon;
grant execute on function public.portfolio_progress_as_of (uuid[], timestamptz) to authenticated;
