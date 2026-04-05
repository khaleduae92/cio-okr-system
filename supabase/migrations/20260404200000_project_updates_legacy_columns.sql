-- If project_updates was created with body/author, rename to message/author_name and add author_role.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'project_updates' and column_name = 'body'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'project_updates' and column_name = 'message'
  ) then
    alter table public.project_updates rename column body to message;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'project_updates' and column_name = 'author'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'project_updates' and column_name = 'author_name'
  ) then
    alter table public.project_updates rename column author to author_name;
  end if;
end $$;

alter table public.project_updates add column if not exists author_role text;

-- Align trigger with last_update_at = now() after column changes.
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
