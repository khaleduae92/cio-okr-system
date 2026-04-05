-- Updates are the single source of truth; private manager_notes removed.
alter table public.projects
  drop column if exists manager_notes;
