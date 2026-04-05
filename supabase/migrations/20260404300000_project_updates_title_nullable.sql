-- Allow inserts without title; denormalized last activity uses message body.
alter table public.project_updates
  alter column title drop not null;

create or replace function public.project_updates_set_parent_last ()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.projects
  set
    last_update = new.message,
    last_update_at = now()
  where id = new.project_id;
  return new;
end;
$$;
