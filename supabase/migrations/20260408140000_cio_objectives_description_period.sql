-- Optional narrative and planning fields for CIO objectives.
alter table public.cio_objectives
  add column if not exists period text,
  add column if not exists description text;
