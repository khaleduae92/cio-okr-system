-- Keep projects.last_update / last_update_at aligned on edit and delete.
create or replace function public.project_updates_refresh_parent_last (p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.projects p
  set
    last_update = lu.message,
    last_update_at = lu.created_at
  from (
    select message, created_at
    from public.project_updates
    where project_id = p_project_id
    order by created_at desc
    limit 1
  ) lu
  where p.id = p_project_id;

  update public.projects p
  set
    last_update = null,
    last_update_at = null
  where p.id = p_project_id
    and not exists (
      select 1 from public.project_updates pu where pu.project_id = p_project_id
    );
end;
$$;

create or replace function public.project_updates_after_change ()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
begin
  if tg_op = 'DELETE' then
    pid := old.project_id;
  else
    pid := new.project_id;
  end if;
  perform public.project_updates_refresh_parent_last(pid);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_project_updates_set_parent_last on public.project_updates;

create trigger trg_project_updates_after_change
  after insert or update or delete on public.project_updates
  for each row
  execute procedure public.project_updates_after_change ();

drop function if exists public.project_updates_set_parent_last ();

-- Allow anon clients to edit and remove updates (same posture as insert).
drop policy if exists "project_updates_update_anon" on public.project_updates;
drop policy if exists "project_updates_delete_anon" on public.project_updates;

create policy "project_updates_update_anon"
  on public.project_updates for update
  to anon
  using (true)
  with check (true);

create policy "project_updates_delete_anon"
  on public.project_updates for delete
  to anon
  using (true);
